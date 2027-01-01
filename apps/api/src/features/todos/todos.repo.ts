import { and, asc, count, eq, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";

import { db, type Executor, type Transaction } from "../../db/db.ts";
import { takeTurns } from "../../db/take-turns.ts";
import { todo } from "./todos.table.ts";

export type TodoRecord = Omit<typeof todo.$inferSelect, "userId" | "updatedAt">;
export type TodoChanges = Partial<Omit<TodoRecord, "id" | "createdAt">>;

const fields = {
  id: todo.id,
  name: todo.name,
  notes: todo.notes,
  dueOn: todo.dueOn,
  repeatEvery: todo.repeatEvery,
  repeatUnit: todo.repeatUnit,
  repeatKind: todo.repeatKind,
  repeatDays: todo.repeatDays,
  repeatWeek: todo.repeatWeek,
  repeatAnchor: todo.repeatAnchor,
  doneAt: todo.doneAt,
  lastDoneOn: todo.lastDoneOn,
  movedOn: todo.movedOn,
  movedAt: todo.movedAt,
  movedBySkip: todo.movedBySkip,
  movedFromDueOn: todo.movedFromDueOn,
  movedFromDoneOn: todo.movedFromDoneOn,
  createdAt: todo.createdAt,
};

const ownedBy = (ref: { userId: string; todoId: string }) =>
  and(eq(todo.id, ref.todoId), eq(todo.userId, ref.userId));

export function findTodos(userId: string, executor: Executor = db): Promise<TodoRecord[]> {
  return executor
    .select(fields)
    .from(todo)
    .where(eq(todo.userId, userId))
    .orderBy(sql`${todo.dueOn} asc nulls last`, asc(todo.createdAt), asc(todo.id));
}

export async function findDueTodos(
  people: readonly { userId: string; today: Temporal.PlainDate }[],
  executor: Executor = db,
): Promise<Map<string, { id: string; name: string; dueOn: Temporal.PlainDate | null }[]>> {
  if (people.length === 0) return new Map();
  const byDate = Map.groupBy(people, ({ today }) => today.toString());
  const dueByTheirDate = [...byDate].map(([today, on]) =>
    and(
      inArray(
        todo.userId,
        on.map(({ userId }) => userId),
      ),
      lte(todo.dueOn, Temporal.PlainDate.from(today)),
    ),
  );
  const rows = await executor
    .select({ userId: todo.userId, id: todo.id, name: todo.name, dueOn: todo.dueOn })
    .from(todo)
    .where(and(isNull(todo.doneAt), isNotNull(todo.dueOn), or(...dueByTheirDate)))
    .orderBy(asc(todo.dueOn), asc(todo.createdAt), asc(todo.id));
  const byPerson = Map.groupBy(rows, ({ userId }) => userId);
  return new Map(
    [...byPerson].map(([userId, due]) => [
      userId,
      due.map(({ id, name, dueOn }) => ({ id, name, dueOn })),
    ]),
  );
}

export async function findTodo(
  ref: { userId: string; todoId: string },
  executor: Executor = db,
): Promise<TodoRecord | null> {
  const rows = await executor.select(fields).from(todo).where(ownedBy(ref)).limit(1);
  return rows[0] ?? null;
}

export async function lockTodo(
  ref: { userId: string; todoId: string },
  tx: Transaction,
): Promise<TodoRecord | null> {
  const rows = await tx.select(fields).from(todo).where(ownedBy(ref)).for("update");
  return rows[0] ?? null;
}

export async function insertTodo(
  values: typeof todo.$inferInsert,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .insert(todo)
    .values(values)
    .onConflictDoNothing({ target: todo.id })
    .returning({ id: todo.id });
  return rows.length > 0;
}

export async function updateTodo(
  ref: { userId: string; todoId: string },
  changes: TodoChanges,
  executor: Executor = db,
): Promise<TodoRecord | null> {
  const rows = await executor.update(todo).set(changes).where(ownedBy(ref)).returning(fields);
  return rows[0] ?? null;
}

export async function deleteTodo(
  ref: { userId: string; todoId: string },
  executor: Executor = db,
): Promise<TodoRecord | null> {
  const rows = await executor.delete(todo).where(ownedBy(ref)).returning(fields);
  return rows[0] ?? null;
}

export async function deleteDoneTodos(userId: string, executor: Executor = db): Promise<number> {
  const rows = await executor
    .delete(todo)
    .where(and(eq(todo.userId, userId), isNotNull(todo.doneAt)))
    .returning({ id: todo.id });
  return rows.length;
}

export async function holdTodos(userId: string, tx: Transaction): Promise<void> {
  await takeTurns(`todos:${userId}`, tx);
}

export async function countTodos(userId: string, executor: Executor = db): Promise<number> {
  const rows = await executor.select({ total: count() }).from(todo).where(eq(todo.userId, userId));
  return rows[0]?.total ?? 0;
}
