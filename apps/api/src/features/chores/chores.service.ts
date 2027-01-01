import { noTransaction, type Executor, type Transaction } from "../../db/db.ts";
import { createOnce } from "../../lib/create-once.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as awayService from "../away/away.service.ts";
import * as householdsService from "../households/households.service.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import { couldBeToday } from "../../lib/client-today.ts";
import { heldDueOn, isDone, isFixedDay } from "./chore-schedule.ts";
import { lateMove, skipTime, takeBack, tick, type ChoreState } from "./chore-moves.ts";
import { logger } from "../../lib/logger.ts";
import * as choresRepo from "./chores.repo.ts";
import {
  readChore,
  readChores,
  readChoresOfAll,
  scheduleOf,
  type ShownChore,
} from "./shown-chores.ts";
import { olderRepeat, repeatOf, repeatValues } from "./repeat-columns.ts";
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
  MoveOnInput,
  Repeat,
  RepeatInput,
  UpdateChoreInput,
} from "./chores.schema.ts";

const MAX_CHORES = 200;

const HISTORY_LENGTH = 10;
const HISTORY_KEPT = 100;

export const writeChores = householdsService.householdWrites("chores");

const upkeepChores = householdsService.householdUpkeep("chores", "away");

export async function getChores(userId: string): Promise<Chore[]> {
  const household = await householdsService.getMembershipOf(userId);
  const chores = await readChores(household.id, { executor: noTransaction });
  annotate("chores", { count: chores.length });
  return chores.map(toChore);
}

export async function getChore(userId: string, choreId: string): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  const household = await householdsService.getMembershipOf(userId);
  return loadDetail(household.id, choreId, noTransaction);
}

export function createChore(userId: string, input: CreateChoreInput): Promise<ChoreDetail> {
  return writeChores(userId, (scope) => createChoreIn(scope, input));
}

export async function createChoreIn(
  scope: HouseholdScope,
  input: CreateChoreInput,
  anchor: Temporal.PlainDate | null = null,
): Promise<ChoreDetail> {
  const { householdId, tx } = scope;
  const id = input.id ?? crypto.randomUUID();

  const { created } = await createOnce({
    hold: () => choresRepo.holdChores(householdId, tx),
    find: () => choresRepo.findChore({ householdId, choreId: id }, tx),
    check: async () => {
      await checkChore(householdId, input, tx);
      checkFixedDay(input.repeat, anchor ?? input.dueOn);
      if ((await choresRepo.countChores(householdId, tx)) >= MAX_CHORES) {
        throw choreLimitReached();
      }
    },
    insert: () => choresRepo.insertChore({ id, householdId, ...toValues(input, anchor) }, tx),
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
    const current = await choresRepo.lockChore(ref, tx);
    if (!current) throw choreNotFound();
    if (await overtaken(ref, edit, tx)) {
      annotate("chores", { overtaken: true });
      return loadDetail(householdId, choreId, tx);
    }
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
    if (changes.repeat !== undefined) checkFixedDay(changes.repeat, merged.dueOn);

    const stopsRepeating = current.repeatEvery !== null && merged.repeat === null;
    if (stopsRepeating) await choresRepo.deleteCompletions(choreId, tx);

    await choresRepo.updateChore(
      ref,
      {
        name: changes.name,
        notes: changes.notes,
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

async function overtaken(
  { householdId, choreId }: { householdId: string; choreId: string },
  { ifDueOn, ifLastOn }: UpdateChoreInput,
  tx: Transaction,
): Promise<boolean> {
  if (!ifDueOn) return false;
  const read = await readChore(householdId, choreId, { executor: tx });
  if (!read) return true;
  return lateMove(read.chore, { ifDueOn, ifLastOn });
}

function stateOf({ stored, shown, heldFrom, latest }: ShownChore): ChoreState {
  return { stored, shown, heldFrom, lastFrom: latest?.previousDueOn ?? null };
}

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

export async function completeChore(
  userId: string,
  choreId: string,
  { today, entryId, lastOn }: MoveOnInput,
): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  if (!couldBeToday(today)) throw implausibleToday();
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, choreId };
    const read = await readChore(householdId, choreId, { today, executor: tx, lock: true });
    if (!read) throw choreNotFound();

    const { shown, record } = read.chore;
    const done = tick(stateOf(read.chore), today, lastOn);
    annotate("chores", {
      repeats: shown.repeat !== null,
      already_done: done.kind === "unchanged",
      overtaken: done.kind === "overtaken",
    });
    if (done.kind !== "done") return loadDetail(householdId, choreId, tx);

    const inserted = await addToHistory(
      {
        id: entryId,
        choreId,
        completedById: userId,
        completedOn: today,
        previousDueOn: record.dueOn,
        nextDueOn: done.dueOn,
      },
      tx,
    );
    if (!inserted) return loadDetail(householdId, choreId, tx);
    if (shown.repeat) await choresRepo.updateChore(ref, { dueOn: done.dueOn }, tx);
    scope.changed();
    return loadDetail(householdId, choreId, tx);
  });
}

async function addToHistory(
  entry: Parameters<typeof choresRepo.insertCompletion>[0],
  tx: Transaction,
): Promise<boolean> {
  const inserted = await choresRepo.insertCompletion(entry, tx);
  if (inserted) await choresRepo.deleteOldestCompletions(entry.choreId, HISTORY_KEPT, tx);
  return inserted;
}

export async function skipChore(
  userId: string,
  choreId: string,
  { today, entryId, lastOn }: MoveOnInput,
): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  if (!couldBeToday(today)) throw implausibleToday();
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, choreId };
    const read = await readChore(householdId, choreId, { today, executor: tx, lock: true });
    if (!read) throw choreNotFound();
    const { record } = read.chore;
    const skipped = skipTime(stateOf(read.chore), today, lastOn);
    if (skipped.kind === "not-repeating") throw notRepeating();
    annotate("chores", {
      already_skipped: skipped.kind === "unchanged",
      overtaken: skipped.kind === "overtaken",
    });
    if (skipped.kind !== "moved") return loadDetail(householdId, choreId, tx);

    const inserted = await addToHistory(
      {
        id: entryId,
        choreId,
        completedById: userId,
        completedOn: today,
        previousDueOn: record.dueOn,
        nextDueOn: skipped.dueOn,
        skipped: true,
      },
      tx,
    );
    if (!inserted) return loadDetail(householdId, choreId, tx);
    await choresRepo.updateChore(ref, { dueOn: skipped.dueOn }, tx);
    scope.changed();
    return loadDetail(householdId, choreId, tx);
  });
}

export async function undoLastCompletion(
  userId: string,
  choreId: string,
  entryId?: string,
): Promise<ChoreDetail> {
  annotate("chores", { chore_id: choreId });
  return writeChores(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, choreId };
    const current = await choresRepo.lockChore(ref, tx);
    if (!current) throw choreNotFound();
    const [latest = null] = await choresRepo.findCompletions(choreId, 1, tx);
    const repeats = current.repeatEvery !== null;
    const taken = takeBack({ repeats, dueOn: current.dueOn, latest }, entryId);
    if (taken.kind === "overtaken") {
      annotate("chores", { overtaken: true });
      return loadDetail(householdId, choreId, tx);
    }
    if (taken.kind === "nothing-to-undo") throw nothingToUndo();

    await choresRepo.deleteCompletion(taken.entryId, tx);
    if (taken.dueOn) await choresRepo.updateChore(ref, { dueOn: taken.dueOn }, tx);
    scope.changed();
    return loadDetail(householdId, choreId, tx);
  });
}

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

export async function findChoresToRemind(
  userIds: readonly string[],
): Promise<Map<string, Chore[]>> {
  const households = await householdsService.householdIdsOf(userIds);
  const chores = await readChoresOfAll([...new Set(households.values())], {
    executor: noTransaction,
  });
  const shown = new Map([...chores].map(([householdId, ofIt]) => [householdId, ofIt.map(toChore)]));
  return new Map(
    [...households].map(([userId, householdId]) => [userId, shown.get(householdId) ?? []]),
  );
}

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
    for (const current of await choresRepo.lockChores(householdId, tx)) {
      const chore = { ...scheduleOf(current, null), assigneeId: current.assigneeId };
      const { dueOn } = heldDueOn(chore, withAll);
      if (!dueOn || !current.dueOn || dueOn.equals(current.dueOn)) continue;
      if (heldDueOn(chore, withRest).dueOn?.equals(dueOn)) continue;
      moves.push({ choreId: current.id, dueOn });
    }
    await choresRepo.updateDueDates(householdId, moves, tx);
    await awayService.deleteTrips([...endedIds], tx);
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
  executor: Executor,
) {
  if (chore.repeat && !chore.dueOn) throw dueDateRequired();
  if (
    chore.assigneeId &&
    !(await householdsService.isMemberOf(householdId, chore.assigneeId, executor))
  ) {
    throw assigneeNotMember();
  }
}

function checkFixedDay(repeat: RepeatInput | null, dueOn: Temporal.PlainDate | null) {
  if (repeat?.kind !== "fixed" || !dueOn) return;
  if (!isFixedDay({ ...repeat, anchor: dueOn }, dueOn)) throw notAFixedDay();
}

async function loadDetail(
  householdId: string,
  choreId: string,
  executor: Executor,
): Promise<ChoreDetail> {
  const read = await readChore(householdId, choreId, { executor, historyLength: HISTORY_LENGTH });
  if (!read) throw choreNotFound();
  return {
    ...toChore(read.chore),
    history: read.history.map(toCompletion),
  };
}

function toValues(input: CreateChoreInput, anchor: Temporal.PlainDate | null) {
  return {
    name: input.name,
    notes: input.notes ?? null,
    ...repeatValues(input.repeat, anchor ?? input.dueOn),
    dueOn: input.dueOn,
    assigneeId: input.assigneeId,
  };
}

function toChore({ record, latest, stored, shown, held, heldFrom }: ShownChore): Chore {
  const repeat = repeatOf(record);
  return {
    id: record.id,
    name: record.name,
    notes: record.notes,
    repeat: olderRepeat(repeat),
    repeatRule: repeat,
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
