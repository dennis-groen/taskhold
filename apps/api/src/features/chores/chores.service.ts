// Business rules for chores. Every member of a household can see, change and do all of its chores;
// nobody else can, and a chore from another household looks the same as one that doesn't exist.
//
// What marking done, skipping and putting off do to a due date is chore-schedule.ts's, shared with
// the web app, and reading a chore as it's sent, held by time away, is shown-chores.ts's. This
// file decides who may do it, locks, and writes.
import type { Executor } from "../../db/db.ts";
import { createOnce } from "../../lib/create-once.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as awayService from "../away/away.service.ts";
import * as householdsService from "../households/households.service.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import { remindsAbout, type DueThing } from "../reminders/reminder-summary.ts";
import { couldBeToday } from "../../lib/client-today.ts";
import { heldDueOn, isDone, isFixedDay, markDone, skip } from "./chore-schedule.ts";
import { logger } from "../../lib/logger.ts";
import * as choresRepo from "./chores.repo.ts";
import {
  readChore,
  readChores,
  readChoresOfAll,
  repeatOf,
  repeatValues,
  scheduleOf,
  type ShownChore,
} from "./shown-chores.ts";
import {
  assigneeNotMember,
  choreIdTaken,
  choreLimitReached,
  choreNotFound,
  completionIdTaken,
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
  CompleteChoreInput,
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
  const chores = await readChores(household.id);
  annotate("chores", { count: chores.length });
  return chores.map(toChore);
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
 * double tap or two people at once count once; nor does a retry with the same `completionId`, even
 * days later.
 */
export async function completeChore(
  userId: string,
  choreId: string,
  { today, completionId }: CompleteChoreInput,
): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  if (!couldBeToday(today)) throw implausibleToday();
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, choreId };
    const chore = await readChore(householdId, choreId, { today, executor: tx, lock: true });
    if (!chore) throw choreNotFound();
    if (await alreadyRecorded(choreId, completionId, tx))
      return loadDetail(householdId, choreId, tx);

    const { shown, record } = chore;
    const done = markDone(shown, today);
    annotate("chores", {
      repeats: shown.repeat !== null,
      already_done: done.kind === "unchanged",
    });
    if (done.kind === "unchanged") return loadDetail(householdId, choreId, tx);

    await addToHistory(
      {
        id: completionId,
        choreId,
        completedById: userId,
        completedOn: today,
        previousDueOn: record.dueOn,
      },
      tx,
    );
    if (shown.repeat) await choresRepo.updateChore(ref, { dueOn: done.dueOn }, tx);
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
  { today, completionId }: CompleteChoreInput,
): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  if (!couldBeToday(today)) throw implausibleToday();
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, choreId };
    const chore = await readChore(householdId, choreId, { today, executor: tx, lock: true });
    if (!chore) throw choreNotFound();
    if (await alreadyRecorded(choreId, completionId, tx))
      return loadDetail(householdId, choreId, tx);
    const skipped = skip(chore.shown, today);
    if (skipped.kind === "not-repeating") throw notRepeating();
    annotate("chores", { already_skipped: skipped.kind === "unchanged" });
    if (skipped.kind === "unchanged") return loadDetail(householdId, choreId, tx);

    await addToHistory(
      {
        id: completionId,
        choreId,
        completedById: userId,
        completedOn: today,
        previousDueOn: chore.record.dueOn,
        skipped: true,
      },
      tx,
    );
    await choresRepo.updateChore(ref, { dueOn: skipped.dueOn }, tx);
    scope.changed();
    return loadDetail(householdId, choreId, tx);
  });
}

/** Whether this is a retry of a completion or skip that got in, by the id the app gave it */
async function alreadyRecorded(choreId: string, completionId: string | undefined, tx: Executor) {
  if (!completionId) return false;
  const recorded = (await choresRepo.findCompletion({ choreId, completionId }, tx)) !== null;
  if (recorded) annotate("chores", { retried: true });
  return recorded;
}

async function addToHistory(
  entry: Parameters<typeof choresRepo.insertCompletion>[0],
  tx: Executor,
): Promise<void> {
  // The chore is locked and doesn't have the entry, so the id is another chore's
  if (!(await choresRepo.insertCompletion(entry, tx))) throw completionIdTaken();
}

/**
 * Takes back a completion or skip: the one named, or the most recent when an older app names none.
 * The due date goes back to what it was, unless someone has done or skipped the chore since: their
 * entry and the date it set stay. An entry that's not there (taken back already, or never made
 * because a housemate had done the chore that day) changes nothing, so a retry can't take back
 * another one.
 */
export async function undoCompletion(
  userId: string,
  choreId: string,
  completionId?: string,
): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, choreId };
    const current = await choresRepo.lockChore(ref, tx);
    if (!current) throw choreNotFound();
    const entry =
      completionId === undefined
        ? (await choresRepo.findCompletions(choreId, 1, tx))[0]
        : await choresRepo.findCompletion({ choreId, completionId }, tx);
    if (!entry) {
      if (completionId === undefined) throw nothingToUndo();
      annotate("chores", { already_undone: true });
      return loadDetail(householdId, choreId, tx);
    }

    const next = await choresRepo.findNextCompletionId({ choreId, completionId: entry.id }, tx);
    await choresRepo.deleteCompletion(entry.id, tx);
    // A repeating chore must keep a due date. previousDueOn can be empty when the chore was a
    // one-off without a date at the time, and has been made to repeat since.
    const repeats = current.repeatEvery !== null;
    if (next) {
      // Undoing the later entry as well then goes back to before both
      await choresRepo.setPreviousDueOn(next, entry.previousDueOn, tx);
    } else if (repeats && entry.previousDueOn !== null) {
      await choresRepo.updateChore(ref, { dueOn: entry.previousDueOn }, tx);
    }
    scope.changed();
    return loadDetail(householdId, choreId, tx);
  });
}

/** Removes the chores that are done (see isDone). Returns how many went. */
export async function clearDoneChores(userId: string): Promise<number> {
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const done = (await readChores(householdId, { executor: tx })).filter(({ stored }) =>
      isDone(stored),
    );
    const removed = await choresRepo.deleteChores(
      householdId,
      done.map(({ record }) => record.id),
      tx,
    );
    annotate("chores", { removed_count: removed });
    if (removed > 0) scope.changed();
    return removed;
  });
}

/**
 * For reminders: each person's chores the daily reminder is about (`remindsAbout`), with their due
 * dates, by user id. `dailyReminder` decides which of them are due. Someone in no household is
 * left out.
 */
export async function findChoresToRemind(
  userIds: readonly string[],
): Promise<Map<string, DueThing[]>> {
  const households = await householdsService.householdIdsOf(userIds);
  // Held against the UTC date, like the list, not the person's own
  const chores = await readChoresOfAll([...new Set(households.values())]);
  return new Map(
    [...households].map(([userId, householdId]) => [
      userId,
      (chores.get(householdId) ?? [])
        .map(toChore)
        .filter((chore) => remindsAbout(chore, userId))
        .map(({ name, dueOn }) => ({ name, dueOn })),
    ]),
  );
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
    const trips = await awayService.findTripsOf(householdId, tx);
    const memberIds = await householdsService.memberIdsOf(householdId, tx);
    const withAll = { trips, memberIds, today: utcToday };
    const withRest = { ...withAll, trips: trips.filter((trip) => !endedIds.has(trip.id)) };
    const moves: { choreId: string; dueOn: Temporal.PlainDate }[] = [];
    // Locked like any other write to a chore, so a tap at the same time can't be lost
    for (const current of await choresRepo.lockChores(householdId, tx)) {
      const chore = { ...scheduleOf(current, null), assigneeId: current.assigneeId };
      const { dueOn } = heldDueOn(chore, withAll);
      if (!dueOn || !current.dueOn || dueOn.equals(current.dueOn)) continue;
      if (heldDueOn(chore, withRest).dueOn?.equals(dueOn)) continue;
      moves.push({ choreId: current.id, dueOn });
    }
    await choresRepo.updateDueDates(householdId, moves, tx);
    await awayService.deleteTrips([...endedIds], tx);
    // Trips went, so time away changed whether or not a chore did
    announce();
    return moves.length;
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
  const chore = await readChore(householdId, choreId, { executor });
  if (!chore) throw choreNotFound();
  const history = await choresRepo.findCompletions(choreId, HISTORY_LENGTH, executor);
  return {
    ...toChore(chore),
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

function toChore({ record, latest, stored, shown, held, heldFrom }: ShownChore): Chore {
  return {
    id: record.id,
    name: record.name,
    repeat: repeatOf(record),
    dueOn: shown.dueOn,
    assignee: record.assignee,
    lastCompletion: latest && toCompletion(latest),
    done: isDone(stored),
    held,
    heldFrom,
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
