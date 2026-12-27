// Reads a household's chores the way the API sends them. While members are away, the due date
// sent isn't always the stored one (docs/adr/0007-away-holds-chores-without-moving-due-dates.md),
// so every read of a chore's due date, reminders included, comes through here: it picks the
// household's trips and members on the same executor as the chores, works out today, and holds
// each chore with heldDueOn. Also maps a chore's columns to and from its repeat rule.
import type { Executor, Transaction } from "../../db/db.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as awayService from "../away/away.service.ts";
import * as householdsService from "../households/households.service.ts";
import { LAST_DAY, heldDueOn, type ChoreSchedule, type Trip } from "./chore-schedule.ts";
import * as choresRepo from "./chores.repo.ts";
import type { ChoreRecord, CompletionRecord } from "./chores.repo.ts";
import type { Repeat, RepeatInput } from "./chores.schema.ts";

/** A chore as the API sends it: its row, newest history entry, and due date held by time away */
export type ShownChore = {
  record: ChoreRecord;
  latest: CompletionRecord | null;
  /** As the repeat rule set it: for isDone, Undo and settling */
  stored: ChoreSchedule;
  /** Due on the day the app shows (a held chore's day home): for the response, markDone, skip, reminders */
  shown: ChoreSchedule;
  held: boolean;
  heldFrom: Temporal.PlainDate | null;
};

type ReadOptions = {
  /**
   * Defaults to the UTC date: the server can't know each reader's, so a held chore's flag can be
   * a day out at the very start or end of a trip in far time zones
   */
  today?: Temporal.PlainDate;
  /** A write's tx. Trips and members are read with it too */
  executor?: Executor;
};

/** The household's chores, soonest due (as stored) first */
export async function readChores(
  householdId: string,
  options: ReadOptions = {},
): Promise<ShownChore[]> {
  return (await readChoresOfAll([householdId], options)).get(householdId) ?? [];
}

/** Each household's chores as readChores gives them, by household id, in the same few queries */
export async function readChoresOfAll(
  householdIds: readonly string[],
  options: ReadOptions = {},
): Promise<Map<string, ShownChore[]>> {
  const { executor } = options;
  const chores = await choresRepo.findChoresOfAll(householdIds, executor);
  const latest = await choresRepo.findLatestCompletions(
    [...chores.values()].flat().map((record) => record.id),
    executor,
  );
  const awayIn = await awayOfAll(householdIds, options);
  const shown = new Map<string, ShownChore[]>();
  for (const [householdId, records] of chores) {
    const away = awayIn(householdId);
    shown.set(
      householdId,
      records.map((record) => shownChore(record, latest.get(record.id) ?? null, away)),
    );
  }
  return shown;
}

/**
 * One of the household's chores, or null when it has none with that id. With `lock` the row is
 * locked until the transaction ends first, as marking done and skipping need. `history` holds its
 * newest `historyLength` entries, newest first.
 */
export async function readChore(
  householdId: string,
  choreId: string,
  options: { today?: Temporal.PlainDate; historyLength?: number } & (
    | { executor?: Executor; lock?: false }
    | { executor: Transaction; lock: true }
  ) = {},
): Promise<{ chore: ShownChore; history: CompletionRecord[] } | null> {
  const { executor, historyLength = 1 } = options;
  const ref = { householdId, choreId };
  if (options.lock && !(await choresRepo.lockChore(ref, options.executor))) return null;
  const record = await choresRepo.findChore(ref, executor);
  if (!record) return null;
  const history = await choresRepo.findCompletions(choreId, historyLength, executor);
  const awayIn = await awayOfAll([householdId], options);
  return { chore: shownChore(record, history[0] ?? null, awayIn(householdId)), history };
}

/** Who's away in a household, and when, as heldDueOn needs it */
type Away = { trips: Trip[]; memberIds: string[]; today: Temporal.PlainDate };

/** Reads who's away in these households. Returns the function that gives one household's. */
async function awayOfAll(
  householdIds: readonly string[],
  options: ReadOptions,
): Promise<(householdId: string) => Away> {
  const { executor, today = Temporal.Now.plainDateISO("UTC") } = options;
  const trips = await awayService.findTripsOfAll(householdIds, executor);
  // Without trips nothing is held, and the members needn't be read
  const memberIds = await householdsService.memberIdsOfAll([...trips.keys()], executor);
  annotate("chores", { trips: [...trips.values()].flat().length });
  return (householdId) => ({
    trips: trips.get(householdId) ?? [],
    memberIds: memberIds.get(householdId) ?? [],
    today,
  });
}

function shownChore(record: ChoreRecord, latest: CompletionRecord | null, away: Away): ShownChore {
  const stored = scheduleOf(record, latest);
  // Someone who left isn't the assignee (findChore), so the chore waits for everyone
  const { dueOn, held, heldFrom } = heldDueOn(
    { ...stored, assigneeId: record.assignee?.id ?? null },
    away,
  );
  return { record, latest, stored, shown: { ...stored, dueOn }, held, heldFrom };
}

type RepeatColumns = Pick<
  ChoreRecord,
  "repeatEvery" | "repeatUnit" | "repeatKind" | "repeatDays" | "repeatAnchor"
>;

/** A chore's repeat rule, from its columns */
export function repeatOf(columns: RepeatColumns): Repeat | null {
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
export function repeatValues(
  repeat: RepeatInput | null,
  dueOn: Temporal.PlainDate | null,
): RepeatColumns {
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

/**
 * A chore as the schedule rules see it, from its row and the newest entry in its history, due on
 * its stored date. Outside this module only settling uses it, comparing trips itself.
 */
export function scheduleOf(
  chore: RepeatColumns & Pick<ChoreRecord, "dueOn">,
  latest: Pick<CompletionRecord, "completedOn" | "skipped"> | null,
): ChoreSchedule {
  return {
    repeat: repeatOf(chore),
    dueOn: chore.dueOn,
    last: latest && { on: latest.completedOn, skipped: latest.skipped },
  };
}
