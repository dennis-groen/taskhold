import { noTransaction, transaction, type Executor } from "../../db/db.ts";
import { announce } from "../live/live-changes.ts";
import { couldBeToday } from "../../lib/client-today.ts";
import { createOnce } from "../../lib/create-once.ts";
import { annotate } from "../../lib/wide-event.ts";
import { choreFromTodo } from "../chores/chore-from-todo.ts";
import * as choresService from "../chores/chores.service.ts";
import { isFixedDay, type RepeatRule } from "../chores/chore-schedule.ts";
import type { ChoreDetail, RepeatInput } from "../chores/chores.schema.ts";
import { anchorOf, repeatOf, repeatValues } from "../chores/repeat-columns.ts";
import type { ReminderTodo } from "../reminders/reminder-picks.ts";
import { edit, skipTime, takeBack, tick, type TodoMove, type TodoState } from "./todo-moves.ts";
import * as todosRepo from "./todos.repo.ts";
import {
  implausibleToday,
  notesChanged,
  nothingToUndo,
  todoDueDateRequired,
  todoIdTaken,
  todoLimitReached,
  todoNotAFixedDay,
  todoNotFound,
  todoNotRepeating,
} from "./todos.errors.ts";
import type {
  CreateTodoInput,
  MoveToChoresInput,
  Todo,
  UndoMoveInput,
  UpdateTodoInput,
} from "./todos.schema.ts";

const MAX_TODOS = 500;

export async function getTodos(userId: string): Promise<Todo[]> {
  const records = await todosRepo.findTodos(userId, noTransaction);
  annotate("todos", { count: records.length });
  return records.map(toTodo);
}

export function findDueTodos(
  people: readonly { userId: string; today: Temporal.PlainDate }[],
): Promise<Map<string, ReminderTodo[]>> {
  return todosRepo.findDueTodos(people, noTransaction);
}

export function createTodo(userId: string, input: CreateTodoInput): Promise<Todo> {
  const id = input.id ?? crypto.randomUUID();
  const repeat = input.repeat ?? null;
  const dueOn = input.dueOn ?? null;
  annotate("todos", { todo_id: id, repeat_kind: repeat && (repeat.kind ?? "rolling") });
  return transaction(async (tx) => {
    const { row, created } = await createOnce({
      hold: () => todosRepo.holdTodos(userId, tx),
      find: () => todosRepo.findTodo({ userId, todoId: id }, tx),
      check: async () => {
        checkRepeat(repeat, dueOn);
        if ((await todosRepo.countTodos(userId, tx)) >= MAX_TODOS) throw todoLimitReached();
      },
      insert: () =>
        todosRepo.insertTodo(
          {
            id,
            userId,
            name: input.name,
            notes: input.notes ?? null,
            dueOn,
            ...repeatValues(repeat, dueOn),
          },
          tx,
        ),
      taken: todoIdTaken,
      gone: todoNotFound,
    });
    if (created) await changed(userId, tx);
    return toTodo(row);
  });
}

export function updateTodo(
  userId: string,
  todoId: string,
  changes: UpdateTodoInput,
): Promise<Todo> {
  return writeTodo(userId, todoId, (current) => {
    const { name, notes, done, ifDueOn } = changes;
    const dueOn = changes.dueOn === undefined ? current.dueOn : changes.dueOn;
    const repeat = changes.repeat === undefined ? undefined : anchored(changes.repeat, dueOn);
    const today = Temporal.Now.plainDateISO("UTC");
    const edited = edit(
      stateOf(current),
      { repeat, dueOn: changes.dueOn, done, ifDueOn },
      today,
      Temporal.Now.instant(),
    );
    if (!edited) return null;
    if (edited.repeat && !edited.dueOn) throw todoDueDateRequired();
    if (changes.repeat !== undefined) checkRepeat(changes.repeat, edited.dueOn);
    return {
      name,
      notes,
      ...changesOf(edited),
      ...(changes.repeat !== undefined && repeatValues(changes.repeat, edited.dueOn)),
    };
  });
}

function anchored(repeat: RepeatInput | null, dueOn: Temporal.PlainDate | null): RepeatRule | null {
  if (repeat?.kind !== "fixed")
    return repeat && { kind: "rolling", every: repeat.every, unit: repeat.unit };
  return { ...repeat, anchor: dueOn ?? Temporal.Now.plainDateISO("UTC") };
}

export function completeTodo(
  userId: string,
  todoId: string,
  today: Temporal.PlainDate,
): Promise<Todo> {
  if (!couldBeToday(today)) throw implausibleToday();
  return writeTodo(userId, todoId, (current) => {
    const ticked = tick(stateOf(current), today, Temporal.Now.instant());
    return ticked && changesOf(ticked);
  });
}

export function skipTodo(userId: string, todoId: string, today: Temporal.PlainDate): Promise<Todo> {
  if (!couldBeToday(today)) throw implausibleToday();
  return writeTodo(userId, todoId, (current) => {
    const skipped = skipTime(stateOf(current), today, Temporal.Now.instant());
    if (skipped.kind === "not-repeating") throw todoNotRepeating();
    return skipped.kind === "moved" ? changesOf(skipped.todo) : null;
  });
}

export function undoLastMove(userId: string, todoId: string, move: UndoMoveInput): Promise<Todo> {
  return writeTodo(userId, todoId, (current) => {
    if (!current.movedOn) throw nothingToUndo();
    const taken = takeBack(stateOf(current), move);
    return taken && changesOf(taken);
  });
}

function stateOf(record: todosRepo.TodoRecord): TodoState {
  const { dueOn, doneAt } = record;
  return { repeat: repeatOf(record), dueOn, doneAt, ...memoryOf(record) };
}

function changesOf(state: TodoState): todosRepo.TodoChanges {
  const { dueOn, doneAt, lastDoneOn, lastMove } = state;
  return { dueOn, doneAt, lastDoneOn, ...moveColumns(lastMove) };
}

function moveColumns(move: TodoMove | null) {
  return {
    movedOn: move?.on ?? null,
    movedAt: move?.at ?? null,
    movedBySkip: move?.skipped ?? null,
    movedFromDueOn: move?.dueOn ?? null,
    movedFromDoneOn: move?.lastDoneOn ?? null,
  };
}

function writeTodo(
  userId: string,
  todoId: string,
  decide: (current: todosRepo.TodoRecord) => todosRepo.TodoChanges | null,
): Promise<Todo> {
  annotate("todos", { todo_id: todoId });
  const ref = { userId, todoId };
  return transaction(async (tx) => {
    const current = await todosRepo.lockTodo(ref, tx);
    if (!current) throw todoNotFound();
    const changes = decide(current);
    annotate("todos", { repeats: current.repeatEvery !== null, unchanged: changes === null });
    if (!changes) return toTodo(current);
    const updated = await todosRepo.updateTodo(ref, changes, tx);
    if (!updated) throw todoNotFound();
    await changed(userId, tx);
    return toTodo(updated);
  });
}

function checkRepeat(repeat: RepeatInput | null, dueOn: Temporal.PlainDate | null) {
  if (!repeat) return;
  if (!dueOn) throw todoDueDateRequired();
  if (repeat.kind === "fixed" && !isFixedDay({ ...repeat, anchor: dueOn }, dueOn)) {
    throw todoNotAFixedDay();
  }
}

export async function deleteTodo(userId: string, todoId: string): Promise<void> {
  annotate("todos", { todo_id: todoId });
  await todosRepo.deleteTodo({ userId, todoId }, noTransaction);
  await changed(userId, noTransaction);
}

export async function clearDoneTodos(userId: string): Promise<number> {
  const removed = await todosRepo.deleteDoneTodos(userId, noTransaction);
  annotate("todos", { removed_count: removed });
  if (removed > 0) await changed(userId, noTransaction);
  return removed;
}

export async function moveToChores(
  userId: string,
  todoId: string,
  { sharedNotes }: MoveToChoresInput,
): Promise<ChoreDetail> {
  annotate("todos", { todo_id: todoId, share_notes: sharedNotes !== undefined });
  return choresService.writeChores(userId, async (scope) => {
    const removed = await todosRepo.deleteTodo({ userId, todoId }, scope.tx);
    if (!removed) throw todoNotFound();
    const chore = choreFromTodo(removed, sharedNotes);
    if (chore === "notes-changed") throw notesChanged();
    await announce({ userId, topic: "todos" }, scope.tx);
    const repeat = repeatOf(removed);
    return choresService.createChoreIn(
      scope,
      {
        name: chore.name,
        notes: chore.notes,
        repeat,
        dueOn: removed.dueOn,
        assigneeId: null,
      },
      anchorOf(repeat),
    );
  });
}

function changed(userId: string, executor: Executor) {
  return announce({ userId, topic: "todos" }, executor);
}

function memoryOf(record: todosRepo.TodoRecord): Pick<Todo, "lastMove" | "lastDoneOn"> {
  const { movedOn: on, movedAt: at, movedBySkip: skipped, movedFromDueOn: dueOn } = record;
  const { lastDoneOn, movedFromDoneOn } = record;
  const known = on !== null && at !== null && skipped !== null && dueOn !== null;
  return {
    lastMove: known ? { on, at, skipped, dueOn, lastDoneOn: movedFromDoneOn } : null,
    lastDoneOn,
  };
}

function toTodo(record: todosRepo.TodoRecord): Todo {
  const { id, name, notes, dueOn, doneAt, createdAt } = record;
  return {
    id,
    name,
    notes,
    dueOn,
    doneAt,
    createdAt,
    done: doneAt !== null,
    repeat: repeatOf(record),
    ...memoryOf(record),
  };
}
