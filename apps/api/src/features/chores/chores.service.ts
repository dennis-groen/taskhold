// Business rules for chores. Every member of a household can see, change and do all of its chores;
// nobody else can, and a chore from another household looks the same as one that doesn't exist.
//
// What marking done, skipping and putting off do to a due date is chore-schedule.ts's, shared with
// the web app. This file decides who may do it, locks, and writes.
import type { Executor } from "../../db/db.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as householdsService from "../households/households.service.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import { couldBeToday } from "./client-today.ts";
import {
  LAST_DAY,
  isDone,
  isFixedDay,
  markDone,
  skip,
  type ChoreSchedule,
} from "./chore-schedule.ts";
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

export async function getChores(userId: string): Promise<Chore[]> {
  const household = await householdsService.getMembershipOf(userId);
  const records = await choresRepo.findChores(household.id);
  const latest = await choresRepo.findLatestCompletions(records.map((record) => record.id));
  annotate("chores", { count: records.length });
  return records.map((record) => toChore(record, latest.get(record.id) ?? null));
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
  const ref = { householdId, choreId: id };

  // A retry of an add that already got in answers with that chore, whatever has changed since
  if (input.id && (await choresRepo.findChore(ref, tx))) {
    annotate("chores", { chore_id: id, retried: true });
    return loadDetail(householdId, id, tx);
  }

  await checkChore(householdId, input, tx);
  checkFixedDay(input.repeat, input.dueOn);
  if ((await choresRepo.countChores(householdId, tx)) >= MAX_CHORES) {
    throw choreLimitReached();
  }
  const inserted = await choresRepo.insertChore({ id, householdId, ...toValues(input) }, tx);
  // Not inserted: a retry that raced its twin, or an id that belongs to another household
  if (!inserted && !(await choresRepo.findChore(ref, tx))) throw choreIdTaken();
  annotate("chores", {
    chore_id: id,
    repeat_kind: input.repeat ? (input.repeat.kind ?? "rolling") : null,
  });
  if (inserted) scope.changed();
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
    const schedule = scheduleOf(current, latest ?? null);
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
    const skipped = skip(scheduleOf(current, latest ?? null), today);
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
 * For reminders: names of the person's chores that aren't done and are due on or before `today`,
 * split into due today and overdue. Their chores are the ones assigned to them or to nobody.
 */
export async function findDueChores(
  userId: string,
  today: Temporal.PlainDate,
): Promise<{ today: string[]; overdue: string[] }> {
  const due = { today: [] as string[], overdue: [] as string[] };
  const household = await householdsService.findMembership(userId);
  if (!household) return due;

  const records = await choresRepo.findChores(household.id);
  const latest = await choresRepo.findLatestCompletions(records.map((record) => record.id));
  for (const record of records) {
    const chore = toChore(record, latest.get(record.id) ?? null);
    if (chore.done || !chore.dueOn) continue;
    if (chore.assignee && chore.assignee.id !== userId) continue;
    const order = Temporal.PlainDate.compare(chore.dueOn, today);
    if (order === 0) due.today.push(chore.name);
    else if (order < 0) due.overdue.push(chore.name);
  }
  return due;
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
    ...toChore(record, history[0] ?? null),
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

function toChore(
  record: choresRepo.ChoreRecord,
  latest: choresRepo.CompletionRecord | null,
): Chore {
  return {
    id: record.id,
    name: record.name,
    repeat: repeatOf(record),
    dueOn: record.dueOn,
    assignee: record.assignee,
    lastCompletion: latest && toCompletion(latest),
    done: isDone(scheduleOf(record, latest)),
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
