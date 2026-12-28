// What each thing a person does turns a to-do's schedule and memory into: a tick, a skip, taking
// back the latest one, putting it off and editing it. One that repeats follows the chores' schedule
// rules (chore-schedule.ts), but keeps no history: only its latest tick or skip, to undo, and the day
// it was last done. The API applies these when it saves; the web app shows the result before the
// API answers. Both import this one file (the web app as @taskhold/api/todo-moves), so the result
// can't differ between them.
//
// Its only import at runtime is chore-schedule.ts, itself a file the web app bundles (lint enforces
// it). Every function is pure: it's handed `today` and `now` rather than reading the clock.
import {
  canPutOff,
  markDone,
  skip,
  type ChoreSchedule,
  type RepeatRule,
} from "../chores/chore-schedule.ts";

/** A tick or skip, made `on` that day `at` that moment, with the due date and last-done day it takes back */
export type TodoMove = {
  on: Temporal.PlainDate;
  at: Temporal.Instant;
  skipped: boolean;
  dueOn: Temporal.PlainDate;
  lastDoneOn: Temporal.PlainDate | null;
};

/** A to-do as these rules see it */
export type TodoState = {
  /** A fixed rule carries its anchor, as chore-schedule.ts takes it */
  repeat: RepeatRule | null;
  /** One that repeats always has one */
  dueOn: Temporal.PlainDate | null;
  /** Only a one-off to-do is ever done; a repeating one moves on instead */
  doneAt: Temporal.Instant | null;
  lastDoneOn: Temporal.PlainDate | null;
  /** Its latest tick or skip, while that can be taken back */
  lastMove: TodoMove | null;
};

/** What each action would set the due date to on `today`; null where it isn't offered */
export type TodoActions = {
  /** Null for a one-off, or one ticked today already */
  complete: Temporal.PlainDate | null;
  /** Null for a one-off, or one skipped today already */
  skip: Temporal.PlainDate | null;
  /** Tomorrow, when it's due today or late and not done */
  putOff: Temporal.PlainDate | null;
};

export function actionsOn(todo: TodoState, today: Temporal.PlainDate): TodoActions {
  // What each would remember doesn't matter here, so any instant will do
  const now = Temporal.Instant.fromEpochMilliseconds(0);
  const skipped = skipTime(todo, today, now);
  return {
    complete: (todo.repeat && tick(todo, today, now)?.dueOn) ?? null,
    skip: skipped.kind === "moved" ? skipped.todo.dueOn : null,
    putOff: canPutOff(scheduleOf(todo, today), today) ? today.add({ days: 1 }) : null,
  };
}

/**
 * Ticked on `today`. A one-off is done; a repeating one is due again on its next time and remembers
 * the move. Null changes nothing: done already, ticked today already so a double tap counts once, or
 * moved on a later day, by a tick or skip that waited offline or came from another time zone.
 */
export function tick(
  todo: TodoState,
  today: Temporal.PlainDate,
  now: Temporal.Instant,
): TodoState | null {
  // Made a one-off on another device meanwhile, it's simply done
  if (!todo.repeat) return todo.doneAt ? null : { ...todo, doneAt: now };
  if (movedSince(scheduleOf(todo, today).last, today)) return null;
  return ticked(todo, today, now);
}

/** A repeating to-do after a tick on `today`, whatever happened on later days */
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
  /** Skipped today already, or moved on a later day */
  | { kind: "unchanged" }
  | { kind: "moved"; todo: TodoState };

/** Lets a repeating to-do pass this time: it's due on its next one, and doesn't count as done */
export function skipTime(
  todo: TodoState,
  today: Temporal.PlainDate,
  now: Temporal.Instant,
): SkipTime {
  const schedule = scheduleOf(todo, today);
  if (movedSince(schedule.last, today)) return { kind: "unchanged" };
  const skipped = skip(schedule, today);
  if (skipped.kind !== "moved") return skipped;
  return { kind: "moved", todo: { ...moved(todo, today, now, true), dueOn: skipped.dueOn } };
}

/**
 * Takes back the latest tick or skip when it's `move`: its due date and last-done day go back. Null
 * when the latest is another one, made since on another device, or there's none.
 */
export function takeBack(
  todo: TodoState,
  move: { on: Temporal.PlainDate; skipped: boolean },
): TodoState | null {
  const { lastMove } = todo;
  if (!lastMove?.on.equals(move.on) || lastMove.skipped !== move.skipped) return null;
  return takenBack(todo, lastMove);
}

/** An edit's schedule fields. `ifDueOn`: only while that's its due date, as a put-off sends. */
export type TodoEdit = {
  repeat?: RepeatRule | null;
  dueOn?: Temporal.PlainDate | null;
  /** From an app that shows a repeating to-do as a one-off, which knows no other way to tick it */
  done?: boolean;
  ifDueOn?: Temporal.PlainDate;
};

/**
 * The to-do after an edit. Rescheduling drops the latest move, as its Undo would bring back a date
 * from before this one; one that stops repeating is open and forgets when it was last done; one
 * that's done and made to repeat needs doing again. Null: a put-off, or its Undo, came after another
 * device moved it on, and changes nothing.
 */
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

/**
 * What done or not done means from an app that shows a repeating to-do as a one-off. Ahead of UTC it
 * may be done today already, a day later than `today`, and a skip that day is no reason to leave
 * it: someone may do it after all. Undone takes back only a tick.
 */
function doneByOlderApp(
  todo: TodoState,
  done: boolean,
  today: Temporal.PlainDate,
  now: Temporal.Instant,
): TodoState {
  if (!done) return todo.lastMove?.skipped === false ? takenBack(todo, todo.lastMove) : todo;
  const { last } = scheduleOf(todo, today);
  if (!last?.skipped && movedSince(last, today)) return todo;
  return ticked(todo, today, now) ?? todo;
}

function takenBack(todo: TodoState, move: TodoMove): TodoState {
  return { ...todo, dueOn: move.dueOn, lastDoneOn: move.lastDoneOn, lastMove: null };
}

/**
 * Whether a put-off from `ifDueOn`, or its Undo, comes after another device moved the to-do on. A
 * put-off leaves no tick or skip to undo, so when there is one, its own Undo is too late: the tick
 * may have led to the same date.
 */
function overtaken(
  { dueOn, lastMove }: TodoState,
  ifDueOn: Temporal.PlainDate,
  to: Temporal.PlainDate | null | undefined,
): boolean {
  if (!dueOn?.equals(ifDueOn)) return true;
  const back = to && Temporal.PlainDate.compare(to, ifDueOn) < 0;
  return Boolean(back && lastMove);
}

/** With a tick or skip on `today` remembered, and what it's about to change */
function moved(
  todo: TodoState,
  today: Temporal.PlainDate,
  now: Temporal.Instant,
  skipped: boolean,
): TodoState {
  const { dueOn, lastDoneOn } = todo;
  return { ...todo, lastMove: dueOn && { on: today, at: now, skipped, dueOn, lastDoneOn } };
}

/** The to-do as the schedule rules read it. A one-off that's done is done for good, whichever day. */
function scheduleOf(todo: TodoState, today: Temporal.PlainDate): ChoreSchedule {
  const { repeat, dueOn, doneAt } = todo;
  if (!repeat) return { repeat, dueOn, last: doneAt && { on: today, skipped: false } };
  return { repeat, dueOn, last: lastOf(todo) };
}

/**
 * The newest thing that happened to a repeating to-do, as a chore's newest history entry: its latest
 * tick or skip while that can be taken back, or else the day it was last done. A tick or skip moves
 * it past that day, so one due by then had its date set back since: it's to do again, and there's
 * nothing that stands in the way.
 */
function lastOf({ dueOn, lastMove, lastDoneOn }: TodoState): ChoreSchedule["last"] {
  const last = lastMove
    ? { on: lastMove.on, skipped: lastMove.skipped }
    : lastDoneOn && { on: lastDoneOn, skipped: false };
  const setBack = last && dueOn && Temporal.PlainDate.compare(dueOn, last.on) <= 0;
  return setBack ? null : last;
}

/**
 * Whether it was ticked or skipped on a day after `today`: a tick or skip made then waited offline,
 * or comes from another time zone, and moving it on again would miss a time.
 */
function movedSince(last: ChoreSchedule["last"], today: Temporal.PlainDate): boolean {
  return last !== null && Temporal.PlainDate.compare(last.on, today) > 0;
}
