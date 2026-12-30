import {
  canPutOff,
  markDone,
  movedSince,
  skip,
  type ChoreSchedule,
  type RepeatRule,
} from "../chores/chore-schedule.ts";

export type TodoMove = {
  on: Temporal.PlainDate;
  at: Temporal.Instant;
  skipped: boolean;
  dueOn: Temporal.PlainDate;
  lastDoneOn: Temporal.PlainDate | null;
};

export type TodoState = {
  repeat: RepeatRule | null;
  dueOn: Temporal.PlainDate | null;
  doneAt: Temporal.Instant | null;
  lastDoneOn: Temporal.PlainDate | null;
  lastMove: TodoMove | null;
};

export type TodoActions = {
  complete: Temporal.PlainDate | null;
  skip: Temporal.PlainDate | null;
  putOff: Temporal.PlainDate | null;
};

export function actionsOn(todo: TodoState, today: Temporal.PlainDate): TodoActions {
  const now = Temporal.Instant.fromEpochMilliseconds(0);
  const skipped = skipTime(todo, today, now);
  return {
    complete: (todo.repeat && tick(todo, today, now)?.dueOn) ?? null,
    skip: skipped.kind === "moved" ? skipped.todo.dueOn : null,
    putOff: canPutOff(scheduleOf(todo, today), today) ? today.add({ days: 1 }) : null,
  };
}

export function tick(
  todo: TodoState,
  today: Temporal.PlainDate,
  now: Temporal.Instant,
): TodoState | null {
  if (!todo.repeat) return todo.doneAt ? null : { ...todo, doneAt: now };
  if (movedSince(scheduleOf(todo, today), today)) return null;
  return ticked(todo, today, now);
}

function ticked(
  todo: TodoState,
  today: Temporal.PlainDate,
  now: Temporal.Instant,
): TodoState | null {
  const done = markDone(scheduleOf(todo, today), today);
  if (done.kind === "unchanged") return null;
  return { ...moved(todo, today, now, false), dueOn: done.dueOn, lastDoneOn: today };
}

export type SkipTime =
  | { kind: "not-repeating" }
  | { kind: "unchanged" }
  | { kind: "moved"; todo: TodoState };

export function skipTime(
  todo: TodoState,
  today: Temporal.PlainDate,
  now: Temporal.Instant,
): SkipTime {
  const schedule = scheduleOf(todo, today);
  if (movedSince(schedule, today)) return { kind: "unchanged" };
  const skipped = skip(schedule, today);
  if (skipped.kind !== "moved") return skipped;
  return { kind: "moved", todo: { ...moved(todo, today, now, true), dueOn: skipped.dueOn } };
}

export function takeBack(
  todo: TodoState,
  move: { on: Temporal.PlainDate; skipped: boolean },
): TodoState | null {
  const { lastMove } = todo;
  if (!lastMove?.on.equals(move.on) || lastMove.skipped !== move.skipped) return null;
  return takenBack(todo, lastMove);
}

export type TodoEdit = {
  repeat?: RepeatRule | null;
  dueOn?: Temporal.PlainDate | null;
  done?: boolean;
  ifDueOn?: Temporal.PlainDate;
};

export function edit(
  todo: TodoState,
  changes: TodoEdit,
  today: Temporal.PlainDate,
  now: Temporal.Instant,
): TodoState | null {
  const { ifDueOn, done } = changes;
  if (ifDueOn && overtaken(todo, ifDueOn, changes.dueOn)) return null;
  const rescheduled = changes.repeat !== undefined || changes.dueOn !== undefined;
  const next: TodoState = {
    ...todo,
    repeat: changes.repeat === undefined ? todo.repeat : changes.repeat,
    dueOn: changes.dueOn === undefined ? todo.dueOn : changes.dueOn,
    lastMove: rescheduled ? null : todo.lastMove,
  };
  if (!next.repeat) {
    const doneAt = done === undefined ? next.doneAt : done ? now : null;
    return { ...next, doneAt, lastDoneOn: null, lastMove: null };
  }
  const byOlderApp = done === undefined ? next : doneByOlderApp(next, done, today, now);
  return { ...byOlderApp, doneAt: null };
}

function doneByOlderApp(
  todo: TodoState,
  done: boolean,
  today: Temporal.PlainDate,
  now: Temporal.Instant,
): TodoState {
  if (!done) return todo.lastMove?.skipped === false ? takenBack(todo, todo.lastMove) : todo;
  const schedule = scheduleOf(todo, today);
  if (!schedule.last?.skipped && movedSince(schedule, today)) return todo;
  return ticked(todo, today, now) ?? todo;
}

function takenBack(todo: TodoState, move: TodoMove): TodoState {
  return { ...todo, dueOn: move.dueOn, lastDoneOn: move.lastDoneOn, lastMove: null };
}

function overtaken(
  { dueOn, lastMove }: TodoState,
  ifDueOn: Temporal.PlainDate,
  to: Temporal.PlainDate | null | undefined,
): boolean {
  if (!dueOn?.equals(ifDueOn)) return true;
  const back = to && Temporal.PlainDate.compare(to, ifDueOn) < 0;
  return Boolean(back && lastMove);
}

function moved(
  todo: TodoState,
  today: Temporal.PlainDate,
  now: Temporal.Instant,
  skipped: boolean,
): TodoState {
  const { dueOn, lastDoneOn } = todo;
  return { ...todo, lastMove: dueOn && { on: today, at: now, skipped, dueOn, lastDoneOn } };
}

function scheduleOf(todo: TodoState, today: Temporal.PlainDate): ChoreSchedule {
  const { repeat, dueOn, doneAt } = todo;
  if (!repeat) return { repeat, dueOn, last: doneAt && { on: today, skipped: false } };
  return { repeat, dueOn, last: lastOf(todo) };
}

function lastOf({ lastMove, lastDoneOn }: TodoState): ChoreSchedule["last"] {
  if (lastMove) return { on: lastMove.on, skipped: lastMove.skipped };
  return lastDoneOn && { on: lastDoneOn, skipped: false };
}
