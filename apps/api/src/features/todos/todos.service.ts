// Business rules for private to-dos. A to-do belongs to one person and only they can see or change
// it; someone else's to-do looks the same as one that doesn't exist. To-dos don't depend on a
// household, except for moving one to the household's chores. One that repeats follows the chores'
// schedule rules (chore-schedule.ts), but keeps no history: only its latest tick or skip, to undo.
import { transaction, type Transaction } from "../../db/db.ts";
import { announce } from "../live/live-changes.ts";
import { couldBeToday } from "../../lib/client-today.ts";
import { createOnce } from "../../lib/create-once.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as choresService from "../chores/chores.service.ts";
import {
  isFixedDay,
  lastOfTodo,
  markDone,
  movedSince,
  skip,
  type ChoreSchedule,
} from "../chores/chore-schedule.ts";
import type { ChoreDetail, RepeatInput } from "../chores/chores.schema.ts";
import { anchorOf, repeatOf, repeatValues } from "../chores/repeat-columns.ts";
import type { DueThing } from "../reminders/reminder-summary.ts";
import * as todosRepo from "./todos.repo.ts";
import {
  implausibleToday,
  nothingToUndo,
  todoDueDateRequired,
  todoIdTaken,
  todoLimitReached,
  todoNotAFixedDay,
  todoNotFound,
  todoNotRepeating,
} from "./todos.errors.ts";
import type { CreateTodoInput, Todo, UndoMoveInput, UpdateTodoInput } from "./todos.schema.ts";

// Far above what a person uses; it keeps one account from filling the shared database
const MAX_TODOS = 500;

// Names and notes are private, so the wide event only ever gets ids and counts

export async function getTodos(userId: string): Promise<Todo[]> {
  const records = await todosRepo.findTodos(userId);
  annotate("todos", { count: records.length });
  return records.map(toTodo);
}

/**
 * For reminders: each person's to-dos still to do that are due on or before their own `today`, by
 * user id. To-dos are private to the person, so these are only ever sent to their own devices.
 */
export function findDueTodos(
  people: readonly { userId: string; today: Temporal.PlainDate }[],
): Promise<Map<string, DueThing[]>> {
  return todosRepo.findDueTodos(people);
}

export async function createTodo(userId: string, input: CreateTodoInput): Promise<Todo> {
  const id = input.id ?? crypto.randomUUID();
  const repeat = input.repeat ?? null;
  const dueOn = input.dueOn ?? null;
  annotate("todos", { todo_id: id, repeat_kind: repeat && (repeat.kind ?? "rolling") });
  // Outside a transaction, so a to-do deleted between the insert and the read-back is gone
  const { row, created } = await createOnce({
    find: () => todosRepo.findTodo({ userId, todoId: id }),
    check: async () => {
      checkRepeat(repeat, dueOn);
      if ((await todosRepo.countTodos(userId)) >= MAX_TODOS) throw todoLimitReached();
    },
    insert: () =>
      todosRepo.insertTodo({
        id,
        userId,
        name: input.name,
        notes: input.notes ?? null,
        dueOn,
        ...repeatValues(repeat, dueOn),
      }),
    taken: todoIdTaken,
    gone: todoNotFound,
  });
  if (created) await changed(userId);
  return toTodo(row);
}

export function updateTodo(
  userId: string,
  todoId: string,
  changes: UpdateTodoInput,
): Promise<Todo> {
  return writeTodo(userId, todoId, (current) => {
    const { name, notes, done, ifDueOn } = changes;
    if (ifDueOn && overtaken(current, ifDueOn, changes.dueOn)) return null;
    const dueOn = changes.dueOn === undefined ? current.dueOn : changes.dueOn;
    const repeat = changes.repeat === undefined ? repeatOf(current) : changes.repeat;
    if (repeat && !dueOn) throw todoDueDateRequired();
    // Setting a fixed rule anchors it on the due date. Moving only the date, as putting it off
    // does, keeps the anchor.
    if (changes.repeat !== undefined) checkRepeat(changes.repeat, dueOn);
    // A tick's Undo would bring back a date from before this one, so it goes with the edit
    const rescheduled = changes.repeat !== undefined || changes.dueOn !== undefined;
    const edited = {
      name,
      notes,
      dueOn,
      ...(changes.repeat !== undefined && repeatValues(changes.repeat, dueOn)),
      ...(rescheduled && NO_MOVE),
    };
    if (!repeat) {
      const doneAt = done === undefined ? undefined : done ? Temporal.Now.instant() : null;
      // One that stops repeating is open, and starts over
      return { ...edited, ...NO_MOVE, lastDoneOn: null, doneAt };
    }
    // Ticked or unticked by an app from before to-dos repeated, which knows no other way and
    // doesn't say what day it is for the person
    const { name: _name, notes: _notes, ...schedule } = edited;
    const moved = done === undefined ? {} : doneByOlderApp({ ...current, ...schedule }, done);
    // One that's done and made to repeat needs doing again
    return { ...edited, ...moved, doneAt: null };
  });
}

/** What done or not done means from an app that shows a repeating to-do as a one-off one */
function doneByOlderApp(todo: todosRepo.TodoRecord, done: boolean): todosRepo.TodoChanges {
  if (done) {
    const today = Temporal.Now.plainDateISO("UTC");
    // Ahead of UTC it may be done today already, a day later than here. A skip that day is no reason
    // to leave it: someone may do it after all.
    const { last } = scheduleOf(todo);
    if (!last?.skipped && movedSince(last, today)) return {};
    return ticked(todo, today) ?? {};
  }
  return todo.movedBySkip === false ? takenBack(todo) : {};
}

/**
 * Ticks the to-do off today, `today` being the date where the person is. One that repeats is due
 * again on its next time. Again the same day changes nothing, so a double tap counts once.
 */
export function completeTodo(
  userId: string,
  todoId: string,
  today: Temporal.PlainDate,
): Promise<Todo> {
  if (!couldBeToday(today)) throw implausibleToday();
  return writeTodo(userId, todoId, (current) => {
    // Made a one-off on another device meanwhile
    if (current.repeatEvery === null) {
      return current.doneAt ? null : { doneAt: Temporal.Now.instant() };
    }
    return movedSince(scheduleOf(current).last, today) ? null : ticked(current, today);
  });
}

/** Lets a repeating to-do pass this time: it's due on its next one, and doesn't count as done */
export function skipTodo(userId: string, todoId: string, today: Temporal.PlainDate): Promise<Todo> {
  if (!couldBeToday(today)) throw implausibleToday();
  return writeTodo(userId, todoId, (current) => {
    const schedule = scheduleOf(current);
    if (movedSince(schedule.last, today)) return null;
    const skipped = skip(schedule, today);
    if (skipped.kind === "not-repeating") throw todoNotRepeating();
    if (skipped.kind === "unchanged") return null;
    return { ...moveFrom(current, today, true), dueOn: skipped.dueOn };
  });
}

/**
 * Takes back the latest tick or skip of a repeating to-do: its due date and Last done go back. `move`
 * says which one is meant, so one made since on another device stays.
 */
export function undoLastMove(userId: string, todoId: string, move: UndoMoveInput): Promise<Todo> {
  return writeTodo(userId, todoId, (current) => {
    if (!current.movedOn) throw nothingToUndo();
    const same = current.movedOn.equals(move.on) && current.movedBySkip === move.skipped;
    return same ? takenBack(current) : null;
  });
}

/** What a tick on `today` changes in a repeating to-do; null when it was ticked by then already */
function ticked(
  current: todosRepo.TodoRecord,
  today: Temporal.PlainDate,
): todosRepo.TodoChanges | null {
  const done = markDone(scheduleOf(current), today);
  if (done.kind === "unchanged") return null;
  return { ...moveFrom(current, today, false), dueOn: done.dueOn, lastDoneOn: today };
}

/** Remembers a tick or skip on `today`, with what it's about to change, for undoLastMove */
function moveFrom(current: todosRepo.TodoRecord, today: Temporal.PlainDate, bySkip: boolean) {
  return {
    movedOn: today,
    movedAt: Temporal.Now.instant(),
    movedBySkip: bySkip,
    movedFromDueOn: current.dueOn,
    movedFromDoneOn: current.lastDoneOn,
  };
}

const NO_MOVE = {
  movedOn: null,
  movedAt: null,
  movedBySkip: null,
  movedFromDueOn: null,
  movedFromDoneOn: null,
};

function takenBack(current: todosRepo.TodoRecord): todosRepo.TodoChanges {
  return { ...NO_MOVE, dueOn: current.movedFromDueOn, lastDoneOn: current.movedFromDoneOn };
}

function scheduleOf(record: todosRepo.TodoRecord): ChoreSchedule {
  return {
    repeat: repeatOf(record),
    dueOn: record.dueOn,
    last: lastOfTodo({ dueOn: record.dueOn, ...memoryOf(record) }),
  };
}

/**
 * Changes one to-do under a lock, by what `decide` makes of it as it is, and tells the person's
 * other devices. Null changes nothing.
 */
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
    // Sent when the write commits
    await changed(userId, tx);
    return toTodo(updated);
  });
}

/**
 * Whether a put-off from `ifDueOn`, or its Undo, comes after another device moved the to-do on. A
 * put-off leaves no tick or skip to undo, so when there is one, its own Undo is too late: the tick
 * may have led to the same date.
 */
function overtaken(
  { dueOn, movedOn }: todosRepo.TodoRecord,
  ifDueOn: Temporal.PlainDate,
  to: Temporal.PlainDate | null | undefined,
): boolean {
  if (!dueOn?.equals(ifDueOn)) return true;
  const back = to && Temporal.PlainDate.compare(to, ifDueOn) < 0;
  return Boolean(back && movedOn);
}

/** One that repeats has a due date, and a fixed rule is set on one of its days, its anchor */
function checkRepeat(repeat: RepeatInput | null, dueOn: Temporal.PlainDate | null) {
  if (!repeat) return;
  if (!dueOn) throw todoDueDateRequired();
  if (repeat.kind === "fixed" && !isFixedDay({ ...repeat, anchor: dueOn }, dueOn)) {
    throw todoNotAFixedDay();
  }
}

/** Deleting a to-do that's already gone succeeds, so a retried delete doesn't fail */
export async function deleteTodo(userId: string, todoId: string): Promise<void> {
  annotate("todos", { todo_id: todoId });
  await todosRepo.deleteTodo({ userId, todoId });
  await changed(userId);
}

/** Removes every done to-do. Returns how many went. */
export async function clearDoneTodos(userId: string): Promise<number> {
  const removed = await todosRepo.deleteDoneTodos(userId);
  annotate("todos", { removed_count: removed });
  if (removed > 0) await changed(userId);
  return removed;
}

/**
 * Turns a private to-do into a chore for the user's household, with the same name, due date and
 * repeat rule and nobody assigned, and removes the to-do. Notes and when it was last done stay
 * private, so they don't go along.
 */
export async function moveToChores(userId: string, todoId: string): Promise<ChoreDetail> {
  annotate("todos", { todo_id: todoId });
  // One write, so a failure (e.g. the chore limit) puts the to-do back
  return choresService.writeChores(userId, async (scope) => {
    // Deleting first locks the row, so moving the same to-do twice at once makes one chore
    const removed = await todosRepo.deleteTodo({ userId, todoId }, scope.tx);
    if (!removed) throw todoNotFound();
    // Sent when the write commits; the new chore is announced to the household by the write
    await announce({ userId, topic: "todos" }, scope.tx);
    const repeat = repeatOf(removed);
    return choresService.createChoreIn(
      scope,
      { name: removed.name.slice(0, 60), repeat, dueOn: removed.dueOn, assigneeId: null },
      anchorOf(repeat),
    );
  });
}

/** Tells the person's other devices that their to-dos changed. Nobody else hears about it. */
function changed(userId: string, tx?: Transaction) {
  return announce({ userId, topic: "todos" }, tx);
}

/** What a repeating to-do remembers: its latest tick or skip, and when it was last done */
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
