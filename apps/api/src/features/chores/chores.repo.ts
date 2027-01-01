import { and, asc, count, desc, eq, inArray, notInArray, sql } from "drizzle-orm";

import type { Executor, Transaction } from "../../db/db.ts";
import { takeTurns } from "../../db/take-turns.ts";
import { user } from "../auth/auth.table.ts";
import { householdMember } from "../households/households.table.ts";
import type { CompletionRecord, ChoreRecord } from "./chores.schema.ts";
import { chore, choreCompletion } from "./chores.table.ts";
import type { RepeatColumns } from "./repeat-columns.ts";

export type { CompletionRecord, ChoreRecord } from "./chores.schema.ts";
export type ChoreValues = Pick<
  typeof chore.$inferInsert,
  | "name"
  | "notes"
  | "repeatEvery"
  | "repeatUnit"
  | "repeatKind"
  | "repeatDays"
  | "repeatWeek"
  | "repeatAnchor"
  | "dueOn"
  | "assigneeId"
>;

const repeatColumns = {
  repeatEvery: chore.repeatEvery,
  repeatUnit: chore.repeatUnit,
  repeatKind: chore.repeatKind,
  repeatDays: chore.repeatDays,
  repeatWeek: chore.repeatWeek,
  repeatAnchor: chore.repeatAnchor,
};

function selectChores(executor: Executor) {
  return executor
    .select({
      id: chore.id,
      householdId: chore.householdId,
      name: chore.name,
      notes: chore.notes,
      ...repeatColumns,
      dueOn: chore.dueOn,
      assigneeId: householdMember.userId,
      assigneeName: user.name,
      assigneeImage: user.image,
      createdAt: chore.createdAt,
    })
    .from(chore)
    .leftJoin(
      householdMember,
      and(
        eq(householdMember.userId, chore.assigneeId),
        eq(householdMember.householdId, chore.householdId),
      ),
    )
    .leftJoin(user, eq(user.id, householdMember.userId));
}

type ChoreRow = Awaited<ReturnType<ReturnType<typeof selectChores>["where"]>>[number];

function toChoreRecord(row: ChoreRow): ChoreRecord {
  return {
    id: row.id,
    name: row.name,
    notes: row.notes,
    repeatEvery: row.repeatEvery,
    repeatUnit: row.repeatUnit,
    repeatKind: row.repeatKind,
    repeatDays: row.repeatDays,
    repeatWeek: row.repeatWeek,
    repeatAnchor: row.repeatAnchor,
    dueOn: row.dueOn,
    assignee:
      row.assigneeId && row.assigneeName
        ? { id: row.assigneeId, name: row.assigneeName, image: row.assigneeImage }
        : null,
    createdAt: row.createdAt,
  };
}

export async function findChoresOfAll(
  householdIds: readonly string[],
  executor: Executor,
): Promise<Map<string, ChoreRecord[]>> {
  if (householdIds.length === 0) return new Map();
  const rows = await selectChores(executor)
    .where(inArray(chore.householdId, [...householdIds]))
    .orderBy(sql`${chore.dueOn} asc nulls last`, asc(chore.createdAt));
  const byHousehold = Map.groupBy(rows, (row) => row.householdId);
  return new Map([...byHousehold].map(([id, chores]) => [id, chores.map(toChoreRecord)]));
}

export async function findChore(
  ref: { householdId: string; choreId: string },
  executor: Executor,
): Promise<ChoreRecord | null> {
  const rows = await selectChores(executor)
    .where(and(eq(chore.id, ref.choreId), eq(chore.householdId, ref.householdId)))
    .limit(1);
  return rows[0] ? toChoreRecord(rows[0]) : null;
}

type LockedChore = RepeatColumns &
  Pick<ChoreRecord, "id" | "dueOn"> & { assigneeId: string | null };

const lockedFields = {
  id: chore.id,
  ...repeatColumns,
  dueOn: chore.dueOn,
  assigneeId: chore.assigneeId,
};

export async function lockChore(
  ref: { householdId: string; choreId: string },
  tx: Transaction,
): Promise<LockedChore | null> {
  const rows = await tx
    .select(lockedFields)
    .from(chore)
    .where(and(eq(chore.id, ref.choreId), eq(chore.householdId, ref.householdId)))
    .for("update");
  return rows[0] ?? null;
}

export function lockChores(householdId: string, tx: Transaction): Promise<LockedChore[]> {
  return tx
    .select(lockedFields)
    .from(chore)
    .where(eq(chore.householdId, householdId))
    .orderBy(asc(chore.id))
    .for("update");
}

export async function insertChore(
  values: ChoreValues & Pick<typeof chore.$inferInsert, "householdId" | "id">,
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .insert(chore)
    .values(values)
    .onConflictDoNothing({ target: chore.id })
    .returning({ id: chore.id });
  return rows.length > 0;
}

export async function updateChore(
  ref: { householdId: string; choreId: string },
  changes: Partial<ChoreValues>,
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .update(chore)
    .set(changes)
    .where(and(eq(chore.id, ref.choreId), eq(chore.householdId, ref.householdId)))
    .returning({ id: chore.id });
  return rows.length > 0;
}

export async function updateDueDates(
  householdId: string,
  moves: readonly { choreId: string; dueOn: Temporal.PlainDate }[],
  tx: Transaction,
): Promise<void> {
  if (moves.length === 0) return;
  const dates = moves.map(
    ({ choreId, dueOn }) => sql`when ${choreId} then ${dueOn.toString()}::date`,
  );
  const dueOn = sql`case ${chore.id} ${sql.join(dates, sql` `)} end`;
  const moved = and(
    eq(chore.householdId, householdId),
    inArray(
      chore.id,
      moves.map(({ choreId }) => choreId),
    ),
  );
  await tx
    .update(choreCompletion)
    .set({ nextDueOn: dueOn })
    .from(chore)
    .where(
      and(eq(choreCompletion.choreId, chore.id), eq(choreCompletion.nextDueOn, chore.dueOn), moved),
    );
  await tx.update(chore).set({ dueOn }).where(moved);
}

export async function deleteChore(
  ref: { householdId: string; choreId: string },
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .delete(chore)
    .where(and(eq(chore.id, ref.choreId), eq(chore.householdId, ref.householdId)))
    .returning({ id: chore.id });
  return rows.length > 0;
}

export async function deleteChores(
  householdId: string,
  choreIds: string[],
  executor: Executor,
): Promise<number> {
  if (choreIds.length === 0) return 0;
  const rows = await executor
    .delete(chore)
    .where(and(eq(chore.householdId, householdId), inArray(chore.id, choreIds)))
    .returning({ id: chore.id });
  return rows.length;
}

const completionFields = {
  id: choreCompletion.id,
  choreId: choreCompletion.choreId,
  completedById: user.id,
  completedByName: user.name,
  completedOn: choreCompletion.completedOn,
  previousDueOn: choreCompletion.previousDueOn,
  nextDueOn: choreCompletion.nextDueOn,
  skipped: choreCompletion.skipped,
  createdAt: choreCompletion.createdAt,
};

function selectCompletions(executor: Executor) {
  return executor
    .select(completionFields)
    .from(choreCompletion)
    .leftJoin(user, eq(user.id, choreCompletion.completedById));
}

type CompletionRow = Awaited<ReturnType<typeof selectCompletions>>[number];

function toCompletionRecord({
  completedById,
  completedByName,
  ...row
}: CompletionRow): CompletionRecord {
  return {
    ...row,
    completedBy:
      completedById && completedByName ? { id: completedById, name: completedByName } : null,
  };
}

const newestFirst = [desc(choreCompletion.createdAt), desc(choreCompletion.id)];

export async function findLatestCompletions(
  choreIds: string[],
  executor: Executor,
): Promise<Map<string, CompletionRecord>> {
  if (choreIds.length === 0) return new Map();
  const rows = await executor
    .selectDistinctOn([choreCompletion.choreId], completionFields)
    .from(choreCompletion)
    .leftJoin(user, eq(user.id, choreCompletion.completedById))
    .where(inArray(choreCompletion.choreId, choreIds))
    .orderBy(choreCompletion.choreId, ...newestFirst);
  return new Map(rows.map((row) => [row.choreId, toCompletionRecord(row)]));
}

export async function findCompletions(
  choreId: string,
  limit: number,
  executor: Executor,
): Promise<CompletionRecord[]> {
  const rows = await selectCompletions(executor)
    .where(eq(choreCompletion.choreId, choreId))
    .orderBy(...newestFirst)
    .limit(limit);
  return rows.map(toCompletionRecord);
}

export async function insertCompletion(
  values: {
    id?: string;
    choreId: string;
    completedById: string;
    completedOn: Temporal.PlainDate;
    previousDueOn: Temporal.PlainDate | null;
    nextDueOn: Temporal.PlainDate | null;
    skipped?: boolean;
  },
  executor: Executor,
): Promise<boolean> {
  const rows = await executor
    .insert(choreCompletion)
    .values(values)
    .onConflictDoNothing({ target: choreCompletion.id })
    .returning({ id: choreCompletion.id });
  return rows.length > 0;
}

export async function deleteCompletion(completionId: string, executor: Executor): Promise<void> {
  await executor.delete(choreCompletion).where(eq(choreCompletion.id, completionId));
}

export async function deleteOldestCompletions(
  choreId: string,
  keep: number,
  executor: Executor,
): Promise<void> {
  const newest = executor
    .select({ id: choreCompletion.id })
    .from(choreCompletion)
    .where(eq(choreCompletion.choreId, choreId))
    .orderBy(...newestFirst)
    .limit(keep);
  await executor
    .delete(choreCompletion)
    .where(and(eq(choreCompletion.choreId, choreId), notInArray(choreCompletion.id, newest)));
}

export async function deleteCompletions(choreId: string, tx: Transaction): Promise<void> {
  await tx.delete(choreCompletion).where(eq(choreCompletion.choreId, choreId));
}

export async function holdChores(householdId: string, tx: Transaction): Promise<void> {
  await takeTurns(`chores:${householdId}`, tx);
}

export async function countChores(householdId: string, executor: Executor): Promise<number> {
  const rows = await executor
    .select({ total: count() })
    .from(chore)
    .where(eq(chore.householdId, householdId));
  return rows[0]?.total ?? 0;
}
