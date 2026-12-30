import type { Executor, Transaction } from "../../db/db.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as awayService from "../away/away.service.ts";
import * as householdsService from "../households/households.service.ts";
import { heldDueOn, type ChoreSchedule, type Trip } from "./chore-schedule.ts";
import * as choresRepo from "./chores.repo.ts";
import type { ChoreRecord, CompletionRecord } from "./chores.repo.ts";
import { repeatOf, type RepeatColumns } from "./repeat-columns.ts";

export type ShownChore = {
  record: ChoreRecord;
  latest: CompletionRecord | null;
  stored: ChoreSchedule;
  shown: ChoreSchedule;
  held: boolean;
  heldFrom: Temporal.PlainDate | null;
};

type ReadOptions = {
  today?: Temporal.PlainDate;
  executor?: Executor;
};

export async function readChores(
  householdId: string,
  options: ReadOptions = {},
): Promise<ShownChore[]> {
  return (await readChoresOfAll([householdId], options)).get(householdId) ?? [];
}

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

type Away = { trips: Trip[]; memberIds: string[]; today: Temporal.PlainDate };

async function awayOfAll(
  householdIds: readonly string[],
  options: ReadOptions,
): Promise<(householdId: string) => Away> {
  const { executor, today = Temporal.Now.plainDateISO("UTC") } = options;
  const trips = await awayService.findTripsOfAll(householdIds, executor);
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
  const { dueOn, held, heldFrom } = heldDueOn(
    { ...stored, assigneeId: record.assignee?.id ?? null },
    away,
  );
  return { record, latest, stored, shown: { ...stored, dueOn }, held, heldFrom };
}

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
