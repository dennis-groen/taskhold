// What a person can do to a chore right now, what each would do, and what the toast says after.
// The rules come from the API (@taskhold/api/chore-moves), which applies the same ones when it
// saves, so what shows before it answers is what it will answer with. This file only turns a
// `Chore` into what they take and their answers into strings; the sheet, the page, the hooks and
// the changes all ask here, so they agree. The app sees only the chore as shown, so the stored and
// shown schedules are the same, and it knows neither the day of the newest tick or skip it showed
// when the change was made nor the date that moved from: those late cases are the API's alone.
import { canPutOff } from "@taskhold/api/chore-schedule";
import { skipTime, tick, type ChoreState } from "@taskhold/api/chore-moves";

import { nextDue } from "@/lib/dates.ts";

import type { Chore } from "./chores.api.ts";
import { scheduleOf } from "./chore-dates.ts";

/** What each action would do if tapped on `today`; null where it isn't offered */
export type ChoreActions = {
  /**
   * When it's due after marking it done (null for a one-off chore). Null when marking it again
   * changes nothing: a repeating chore done today, or a one-off chore that's done.
   */
  markDone: { dueOn: string | null } | null;
  /** When it's due after skipping. Null for a one-off chore, or one skipped today already */
  skip: { dueOn: string } | null;
  /** Tomorrow, when the chore is due today or late; null otherwise */
  putOff: { dueOn: string } | null;
};

export type ChoreAction = keyof ChoreActions;

/** What marking `chore` done, skipping it or putting it off on `today` would do */
export function choreActions(chore: Chore, today: string): ChoreActions {
  const state = choreStateOf(chore);
  const day = Temporal.PlainDate.from(today);
  const done = tick(state, day);
  const skipped = skipTime(state, day);
  return {
    markDone: done.kind === "done" ? { dueOn: done.shownDueOn?.toString() ?? null } : null,
    skip: skipped.kind === "moved" ? { dueOn: skipped.shownDueOn.toString() } : null,
    putOff: canPutOff(state.shown, day) ? { dueOn: day.add({ days: 1 }).toString() } : null,
  };
}

/** The chore as @taskhold/api/chore-moves takes it */
export function choreStateOf(chore: Chore): ChoreState {
  const schedule = scheduleOf(chore);
  return {
    stored: schedule,
    shown: schedule,
    heldFrom: chore.held && chore.heldFrom ? Temporal.PlainDate.from(chore.heldFrom) : null,
    lastFrom: null,
  };
}

/** What the toast after `action` on `chore` says, or null when the action changes nothing */
export function actionToast(
  chore: Chore,
  action: ChoreAction,
  today: string,
): { message: string; detail?: string } | null {
  const actions = choreActions(chore, today);
  if (action === "markDone") {
    const done = actions.markDone;
    if (!done) return null;
    // A one-off chore is done for good, so there's no next time to mention
    const detail = chore.repeat && done.dueOn ? nextDue(done.dueOn, today) : undefined;
    return { message: `${chore.name} is done`, detail };
  }
  if (action === "skip") {
    const skipped = actions.skip;
    if (!skipped) return null;
    return { message: `${chore.name} skipped`, detail: nextDue(skipped.dueOn, today) };
  }
  return actions.putOff && { message: `${chore.name} moved to tomorrow` };
}
