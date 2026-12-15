// Business rules for chores. Every member of a household can see, change and do all of its chores;
// nobody else can, and a chore from another household looks the same as one that doesn't exist.
//
// What marking done, skipping and putting off do to a due date is chore-schedule.ts's, shared with
// the web app. This file decides who may do it, locks, and writes.
import type { Executor } from "../../db/db.ts";
import { createOnce } from "../../lib/create-once.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as awayService from "../away/away.service.ts";
import * as householdsService from "../households/households.service.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import { remindsAbout, type DueThing } from "../reminders/reminder-summary.ts";
import { couldBeToday } from "../../lib/client-today.ts";
import {
  LAST_DAY,
  heldDueOn,
  isDone,
  isFixedDay,
  markDone,
  skip,
  type ChoreSchedule,
  type Trip,
} from "./chore-schedule.ts";
import { logger } from "../../lib/logger.ts";
import * as choresRepo from "./chores.repo.ts";
import {
  assigneeNotMember,
  choreIdTaken,
  choreLimitReached,
  choreNotFound,
  dueDateRequired,
  implausibleToday,
  notAFixedDay,
  notRepeating,
  nothingToUndo,
} from "./chores.errors.ts";
import type {
  Chore,
  ChoreCompletion,
  ChoreDetail,
  CreateChoreInput,
  Repeat,
  RepeatInput,
  UpdateChoreInput,
} from "./chores.schema.ts";

// Far above what a household uses; it keeps one account from filling the shared database
const MAX_CHORES = 200;

/** How many past completions a chore's detail shows */
const HISTORY_LENGTH = 10;

/** Every write to a household's chores goes through here (see householdWrites) */
export const writeChores = householdsService.householdWrites("chores");

/** Writes the server makes to a household's chores on its own */
const upkeepChores = householdsService.householdUpkeep("chores", "away");

export async function getChores(userId: string): Promise<Chore[]> {
  const household = await householdsService.getMembershipOf(userId);
  const records = await choresRepo.findChores(household.id);
  const latest = await choresRepo.findLatestCompletions(records.map((record) => record.id));
  const away = await awayOf(household.id);
  annotate("chores", { count: records.length, trips: away.trips.length });
  return records.map((record) => toChore(record, latest.get(record.id) ?? null, away));
}

export async function getChore(userId: string, choreId: string): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  const household = await householdsService.getMembershipOf(userId);
  return loadDetail(household.id, choreId);
}

export function createChore(userId: string, input: CreateChoreInput): Promise<ChoreDetail> {
  return writeChores(userId, (scope) => createChoreIn(scope, input));
}

/** Creates a chore inside a write another feature opened with writeChores (e.g. moving a to-do) */
export async function createChoreIn(
  scope: HouseholdScope,
  input: CreateChoreInput,
): Promise<ChoreDetail> {
  const { householdId, tx } = scope;
  const id = input.id ?? crypto.randomUUID();

  const { created } = await createOnce({
    find: () => choresRepo.findChore({ householdId, choreId: id }, tx),
    check: async () => {
      await checkChore(householdId, input, tx);
      checkFixedDay(input.repeat, input.dueOn);
      if ((await choresRepo.countChores(householdId, tx)) >= MAX_CHORES) {
        throw choreLimitReached();
      }
    },
    insert: () => choresRepo.insertChore({ id, householdId, ...toValues(input) }, tx),
    taken: choreIdTaken,
  });
  if (created) {
    annotate("chores", {
      chore_id: id,
      repeat_kind: input.repeat ? (input.repeat.kind ?? "rolling") : null,
    });
    scope.changed();
  } else {
    annotate("chores", { chore_id: id, retried: true });
  }
  return loadDetail(householdId, id, tx);
}

export async function updateChore(
  userId: string,
  choreId: string,
  edit: UpdateChoreInput,
): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, choreId };
    // Locked, so the merged result is checked against what's actually there
    const current = await choresRepo.lockChore(ref, tx);
    if (!current) throw choreNotFound();
    // An app from before fixed repeats shows a fixed rule as a rolling one, and sends that back
    // with any edit (a monthly one even as weekly). It can't mean to change a rule it can't show.
    const fromOlderApp = edit.repeat != null && edit.repeat.kind === undefined;
    const changes =
      fromOlderApp && current.repeatKind === "fixed" ? { ...edit, repeat: undefined } : edit;
    annotate("chores", { kept_fixed_rule: changes !== edit });

    const merged = {
      repeat: changes.repeat !== undefined ? changes.repeat : repeatOf(current),
      dueOn: changes.dueOn !== undefined ? changes.dueOn : current.dueOn,
      assigneeId: changes.assigneeId ?? null,
    };
    await checkChore(householdId, merged, tx);
    // Setting a fixed rule anchors it on the due date. Moving only the date, as putting it off
    // does, keeps the anchor: the chore is back on its days once it's next done.
    if (changes.repeat !== undefined) checkFixedDay(changes.repeat, merged.dueOn);

    // A one-off chore is done when the newest entry in its history is a completion. Entries from
    // when it repeated would make it done the moment it stops, so it starts over without them.
    const stopsRepeating = current.repeatEvery !== null && merged.repeat === null;
    if (stopsRepeating) await choresRepo.deleteCompletions(choreId, tx);

    await choresRepo.updateChore(
      ref,
      {
        name: changes.name,
        ...(changes.repeat !== undefined && repeatValues(changes.repeat, merged.dueOn)),
        dueOn: changes.dueOn,
        assigneeId: changes.assigneeId,
      },
      tx,
    );
    scope.changed();
    return loadDetail(householdId, choreId, tx);
  });
}

/** Deleting a chore that's already gone, or isn't the household's, does nothing, like for to-dos */
export async function deleteChore(userId: string, choreId: string): Promise<void> {
  annotate("chores", { chore_id: choreId });
  await writeChores(userId, async (scope) => {
    const deleted = await choresRepo.deleteChore(
      { householdId: scope.householdId, choreId },
      scope.tx,
    );
    if (deleted) scope.changed();
  });
}

/**
 * Records that the user did the chore today, `today` being the date where they are. A repeating
 * chore is next due one interval after today. Doing it again the same day changes nothing, so a
 * double tap or two people at once count once.
 */
export async function completeChore(
  userId: string,
  choreId: string,
  today: Temporal.PlainDate,
): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  if (!couldBeToday(today)) throw implausibleToday();
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, choreId };
    const current = await choresRepo.lockChore(ref, tx);
    if (!current) throw choreNotFound();

    const [latest] = await choresRepo.findCompletions(choreId, 1, tx);
    const schedule = await shownSchedule(householdId, current, latest ?? null, today);
    const done = markDone(schedule, today);
    annotate("chores", {
      repeats: schedule.repeat !== null,
      already_done: done.kind === "unchanged",
    });
    if (done.kind === "unchanged") return loadDetail(householdId, choreId, tx);

    await choresRepo.insertCompletion(
      { choreId, completedById: userId, completedOn: today, previousDueOn: current.dueOn },
      tx,
    );
    if (schedule.repeat) await choresRepo.updateChore(ref, { dueOn: done.dueOn }, tx);
    scope.changed();
    return loadDetail(householdId, choreId, tx);
  });
}

/**
 * Skips a repeating chore this time: its due date moves one repeat on (see chore-schedule.ts) and
 * the skip goes in its history, so Undo can put the date back and nobody's credited with doing it.
 * Skipping twice the same day changes nothing, so a double tap counts once.
 */
export async function skipChore(
  userId: string,
  choreId: string,
  today: Temporal.PlainDate,
): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  if (!couldBeToday(today)) throw implausibleToday();
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, choreId };
    const current = await choresRepo.lockChore(ref, tx);
    if (!current) throw choreNotFound();
    const [latest] = await choresRepo.findCompletions(choreId, 1, tx);
    const skipped = skip(await shownSchedule(householdId, current, latest ?? null, today), today);
    if (skipped.kind === "not-repeating") throw notRepeating();
    annotate("chores", { already_skipped: skipped.kind === "unchanged" });
    if (skipped.kind === "unchanged") return loadDetail(householdId, choreId, tx);

    await choresRepo.insertCompletion(
      {
        choreId,
        completedById: userId,
        completedOn: today,
        previousDueOn: current.dueOn,
        skipped: true,
      },
      tx,
    );
    await choresRepo.updateChore(ref, { dueOn: skipped.dueOn }, tx);
    scope.changed();
    return loadDetail(householdId, choreId, tx);
  });
}

/**
 * Removes the chore's most recent completion or skip and puts its due date back to what it was
 */
export async function undoLastCompletion(userId: string, choreId: string): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, choreId };
    const current = await choresRepo.lockChore(ref, tx);
    if (!current) throw choreNotFound();
    const [latest] = await choresRepo.findCompletions(choreId, 1, tx);
    if (!latest) throw nothingToUndo();

    await choresRepo.deleteCompletion(latest.id, tx);
    // A repeating chore must keep a due date. previousDueOn can be empty when the chore was a
    // one-off without a date at the time, and has been made to repeat since.
    const repeats = current.repeatEvery !== null;
    if (repeats && latest.previousDueOn !== null) {
      await choresRepo.updateChore(ref, { dueOn: latest.previousDueOn }, tx);
    }
    scope.changed();
    return loadDetail(householdId, choreId, tx);
  });
}

/** Removes the chores that are done (see isDone). Returns how many went. */
export async function clearDoneChores(userId: string): Promise<number> {
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const records = await choresRepo.findChores(householdId, tx);
    const latest = await choresRepo.findLatestCompletions(
      records.map((record) => record.id),
      tx,
    );
    const done = records.filter((record) =>
      isDone(scheduleOf(record, latest.get(record.id) ?? null)),
    );
    const removed = await choresRepo.deleteChores(
      householdId,
      done.map((record) => record.id),
      tx,
    );
    annotate("chores", { removed_count: removed });
    if (removed > 0) scope.changed();
    return removed;
  });
}

/**
 * For reminders: the person's chores the daily reminder is about (`remindsAbout`), with their due
 * dates. `dailyReminder` decides which of them are due.
 */
export async function findChoresToRemind(userId: string): Promise<DueThing[]> {
  const household = await householdsService.findMembership(userId);
  if (!household) return [];

  const records = await choresRepo.findChores(household.id);
  const latest = await choresRepo.findLatestCompletions(records.map((record) => record.id));
  const away = await awayOf(household.id);
  return records
    .map((record) => toChore(record, latest.get(record.id) ?? null, away))
    .filter((chore) => remindsAbout(chore, userId))
    .map(({ name, dueOn }) => ({ name, dueOn }));
}

/**
 * Writes the due dates ended trips held into their chores, then deletes the trips, so nothing has
 * to remember finished trips (docs/adr/0007). A trip counts as ended once its last day is over in
 * every time zone. The dates written are the ones the API was already sending, so nobody sees a
 * change. Runs from chores.scheduler.ts.
 */
export async function settleEndedTrips(
  utcToday: Temporal.PlainDate,
): Promise<{ trips: number; chores: number }> {
  const ended = await awayService.findTripsEndedBefore(utcToday.subtract({ days: 1 }));
  const households = new Map<string, Set<string>>();
  for (const trip of ended) {
    households.set(trip.householdId, (households.get(trip.householdId) ?? new Set()).add(trip.id));
  }
  let moved = 0;
  let failed = 0;
  for (const [householdId, endedIds] of households) {
    // One household's failure is logged, and the others are still settled
    try {
      moved += (await settleHousehold(householdId, endedIds, utcToday)) ?? 0;
    } catch (error) {
      failed += 1;
      logger.error({ err: error, householdId }, "Couldn't settle a household's ended trips");
    }
  }
  annotate("chores", { settled_trips: ended.length, settled_chores: moved, settle_failed: failed });
  return { trips: ended.length, chores: moved };
}

/**
 * Writes the dates `endedIds` held into the household's chores and deletes those trips. A chore
 * is written only where the ended trips change its date: worked out with every trip, then with
 * the ones still to come or under way, which hold it as before.
 */
function settleHousehold(
  householdId: string,
  endedIds: ReadonlySet<string>,
  utcToday: Temporal.PlainDate,
): Promise<number | null> {
  return upkeepChores(householdId, async ({ tx, changed: announce }) => {
    const trips = await awayService.findTripsOf(householdId);
    const memberIds = await householdsService.memberIdsOf(householdId);
    const withAll = { trips, memberIds, today: utcToday };
    const withRest = { ...withAll, trips: trips.filter((trip) => !endedIds.has(trip.id)) };
    let written = 0;
    for (const { id } of await choresRepo.findChores(householdId, tx)) {
      // Locked like any other write to the chore, so a tap at the same time can't be lost
      const ref = { householdId, choreId: id };
      const current = await choresRepo.lockChore(ref, tx);
      if (!current) continue;
      const chore = { ...scheduleOf(current, null), assigneeId: current.assigneeId };
      const { dueOn } = heldDueOn(chore, withAll);
      if (!dueOn || !current.dueOn || dueOn.equals(current.dueOn)) continue;
      if (heldDueOn(chore, withRest).dueOn?.equals(dueOn)) continue;
      await choresRepo.updateChore(ref, { dueOn }, tx);
      written += 1;
    }
    await awayService.deleteTrips([...endedIds], tx);
    // Trips went, so time away changed whether or not a chore did
    announce();
    return written;
  });
}

async function checkChore(
  householdId: string,
  chore: {
    repeat: Repeat | RepeatInput | null;
    dueOn: Temporal.PlainDate | null;
    assigneeId: string | null;
  },
  executor?: Executor,
) {
  if (chore.repeat && !chore.dueOn) throw dueDateRequired();
  if (
    chore.assigneeId &&
    !(await householdsService.isMemberOf(householdId, chore.assigneeId, executor))
  ) {
    throw assigneeNotMember();
  }
}

/** A fixed rule is set on one of its own days, which becomes its anchor */
function checkFixedDay(repeat: RepeatInput | null, dueOn: Temporal.PlainDate | null) {
  if (repeat?.kind !== "fixed" || !dueOn) return;
  if (!isFixedDay({ ...repeat, anchor: dueOn }, dueOn)) throw notAFixedDay();
}

async function loadDetail(
  householdId: string,
  choreId: string,
  executor?: Executor,
): Promise<ChoreDetail> {
  const record = await choresRepo.findChore({ householdId, choreId }, executor);
  if (!record) throw choreNotFound();
  const history = await choresRepo.findCompletions(choreId, HISTORY_LENGTH, executor);
  return {
    ...toChore(record, history[0] ?? null, await awayOf(householdId)),
    history: history.map(toCompletion),
  };
}

function toValues(input: CreateChoreInput) {
  return {
    name: input.name,
    ...repeatValues(input.repeat, input.dueOn),
    dueOn: input.dueOn,
    assigneeId: input.assigneeId,
  };
}

/** Who's away in a household, and when, as heldDueOn needs it */
type Away = { trips: Trip[]; memberIds: string[]; today: Temporal.PlainDate };

/**
 * The household's trips and members. Today is the UTC date: the server can't know each reader's,
 * so a held chore's flag can be a day out at the very start or end of a trip in far time zones.
 */
async function awayOf(
  householdId: string,
  today = Temporal.Now.plainDateISO("UTC"),
): Promise<Away> {
  const trips = await awayService.findTripsOf(householdId);
  // Without trips nothing is held, and the members needn't be read
  const memberIds = trips.length > 0 ? await householdsService.memberIdsOf(householdId) : [];
  return { trips, memberIds, today };
}

/**
 * The chore as the schedule rules see it, due on the day the app shows (a held chore's day home),
 * so marking it done or skipping it moves on from that day, the way the app shows it before the
 * API answers
 */
async function shownSchedule(
  householdId: string,
  chore: Parameters<typeof scheduleOf>[0] & { assigneeId: string | null },
  latest: choresRepo.CompletionRecord | null,
  today: Temporal.PlainDate,
): Promise<ChoreSchedule> {
  const schedule = scheduleOf(chore, latest);
  const { dueOn } = heldDueOn(
    { ...schedule, assigneeId: chore.assigneeId },
    await awayOf(householdId, today),
  );
  return { ...schedule, dueOn };
}

function toChore(
  record: choresRepo.ChoreRecord,
  latest: choresRepo.CompletionRecord | null,
  away: Away,
): Chore {
  const schedule = scheduleOf(record, latest);
  const { dueOn, held, heldFrom } = heldDueOn(
    { ...schedule, assigneeId: record.assignee?.id ?? null },
    away,
  );
  return {
    id: record.id,
    name: record.name,
    repeat: repeatOf(record),
    dueOn,
    assignee: record.assignee,
    lastCompletion: latest && toCompletion(latest),
    done: isDone(schedule),
    held,
    heldFrom,
  };
}

type RepeatColumns = Pick<
  choresRepo.ChoreRecord,
  "repeatEvery" | "repeatUnit" | "repeatKind" | "repeatDays" | "repeatAnchor"
>;

/** A chore's repeat rule, from its columns */
function repeatOf(columns: RepeatColumns): Repeat | null {
  const { repeatEvery: every, repeatUnit: unit, repeatDays: days, repeatAnchor: anchor } = columns;
  if (every === null || unit === null) return null;
  if (columns.repeatKind === "fixed" && days && anchor) {
    const [day = LAST_DAY] = days;
    return unit === "month"
      ? { kind: "fixed", unit, every: 1, days: [day], anchor }
      : { kind: "fixed", unit: "week", every, days, anchor };
  }
  // A month is only ever fixed (chore_repeat_kind_check)
  return unit === "month" ? null : { kind: "rolling", every, unit };
}

/** The columns that hold a repeat rule. A fixed rule is anchored on the due date it's set with. */
function repeatValues(repeat: RepeatInput | null, dueOn: Temporal.PlainDate | null): RepeatColumns {
  if (repeat?.kind !== "fixed") {
    return {
      repeatEvery: repeat?.every ?? null,
      repeatUnit: repeat?.unit ?? null,
      repeatKind: "rolling",
      repeatDays: null,
      repeatAnchor: null,
    };
  }
  return {
    repeatEvery: repeat.every,
    repeatUnit: repeat.unit,
    repeatKind: "fixed",
    repeatDays: [...repeat.days],
    repeatAnchor: dueOn,
  };
}

/** A chore as the schedule rules see it, from its row and the newest entry in its history */
function scheduleOf(
  chore: RepeatColumns & Pick<choresRepo.ChoreRecord, "dueOn">,
  latest: Pick<choresRepo.CompletionRecord, "completedOn" | "skipped"> | null,
): ChoreSchedule {
  const { dueOn } = chore;
  return {
    repeat: repeatOf(chore),
    dueOn,
    last: latest && { on: latest.completedOn, skipped: latest.skipped },
  };
}

function toCompletion(record: choresRepo.CompletionRecord): ChoreCompletion {
  return {
    id: record.id,
    completedBy: record.completedBy,
    completedOn: record.completedOn,
    skipped: record.skipped,
    createdAt: record.createdAt,
  };
}
