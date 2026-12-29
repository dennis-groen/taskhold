// What a person can do to a chore right now, what each would do, and what the toast says after.
// The schedule rules themselves come from the API (@taskhold/api/chore-schedule); this module is
// the one place the web app asks them, so the sheet, the page, the hooks and the changes agree.
import { canPutOff, heldAgain, markDone, movedSince, skip } from "@taskhold/api/chore-schedule";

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
  const schedule = scheduleOf(chore);
  const day = Temporal.PlainDate.from(today);
  // Done or skipped on a later day already: a tap that waited, or from another time zone
  const late = movedSince(schedule, day);
  const done = markDone(schedule, day);
  const skipped = skip(schedule, day);
  return {
    markDone:
      done.kind === "done" && !late
        ? { dueOn: done.dueOn && heldTill(chore, done.dueOn, day) }
        : null,
    skip: skipped.kind === "moved" && !late ? { dueOn: heldTill(chore, skipped.dueOn, day) } : null,
    putOff: canPutOff(schedule, day) ? { dueOn: day.add({ days: 1 }).toString() } : null,
  };
}

/** `dueOn`, or the held chore's day home when the time away would hold that date too */
function heldTill(chore: Chore, dueOn: Temporal.PlainDate, today: Temporal.PlainDate): string {
  const shown = {
    dueOn: scheduleOf(chore).dueOn,
    heldFrom: chore.held && chore.heldFrom ? Temporal.PlainDate.from(chore.heldFrom) : null,
  };
  const again = heldAgain(shown, dueOn, today);
  return again && chore.dueOn ? chore.dueOn : dueOn.toString();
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
