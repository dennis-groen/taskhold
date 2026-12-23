// What a person can do to a chore right now, what each would do, and what the toast says after.
// The schedule rules themselves come from the API (@taskhold/api/chore-schedule); this module is
// the one place the web app asks them, so the sheet, the page, the hooks and the changes agree.
import { canPutOff, heldAgain, markDone, skip } from "@taskhold/api/chore-schedule";

import { pastDateLabel, rowDueLabel, shortDate } from "@/lib/dates.ts";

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
  const done = markDone(schedule, day);
  const skipped = skip(schedule, day);
  return {
    markDone:
      done.kind === "done"
        ? { dueOn: done.dueOn ? heldTill(chore, done.dueOn.toString(), today) : null }
        : null,
    skip:
      skipped.kind === "moved" ? { dueOn: heldTill(chore, skipped.dueOn.toString(), today) } : null,
    putOff: canPutOff(schedule, day) ? { dueOn: day.add({ days: 1 }).toString() } : null,
  };
}

/** `dueOn`, or the held chore's day home when the time away would hold that date too */
function heldTill(chore: Chore, dueOn: string, today: string): string {
  const shown = {
    dueOn: chore.dueOn ? Temporal.PlainDate.from(chore.dueOn) : null,
    heldFrom: chore.held && chore.heldFrom ? Temporal.PlainDate.from(chore.heldFrom) : null,
  };
  const again = heldAgain(shown, Temporal.PlainDate.from(dueOn), Temporal.PlainDate.from(today));
  return again && chore.dueOn ? chore.dueOn : dueOn;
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

/** "Next due tomorrow, Fri 20 Nov", or "Next due Sat 21 Nov" when the day says it all */
function nextDue(dueOn: string, today: string): string {
  const when = rowDueLabel(dueOn, today);
  return when && when !== shortDate(dueOn)
    ? `Next due ${when.toLowerCase()}, ${shortDate(dueOn)}`
    : `Next due ${shortDate(dueOn)}`;
}

/**
 * What the sheet says in place of Mark done when marking it again changes nothing: a one-off chore
 * is done for good, on the day it was done; a repeating one was done today
 */
export function doneNote(chore: Chore, today: string): { title: string; detail?: string } {
  if (chore.done && chore.lastCompletion) {
    return { title: `Done ${pastDateLabel(chore.lastCompletion.completedOn, today)}` };
  }
  return { title: "Done today", detail: "Marking it again changes nothing" };
}

/**
 * When the chore was last done, for its sheet. The newest entry can be a skip, which isn't doing
 * it, so then the history (newest first) has it; undefined while that hasn't loaded.
 */
export function lastDoneLabel(
  chore: Pick<Chore, "lastCompletion">,
  history: readonly { completedOn: string; skipped: boolean }[] | undefined,
  today: string,
): string {
  const newest = chore.lastCompletion;
  if (!newest) return "Not yet";
  const done = newest.skipped ? history?.find((entry) => !entry.skipped) : newest;
  if (done) return capitalised(pastDateLabel(done.completedOn, today));
  return history ? "Not yet" : "Skipped last time";
}

function capitalised(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** How long the newest entry in a chore's history can be taken back; after that it stands */
const UNDO_WITHIN = Temporal.Duration.from({ hours: 24 });

/** Whether the newest entry of `history` (newest first) can still be taken back at `now` */
export function canUndoNewest(
  history: readonly { createdAt: string }[],
  now: Temporal.Instant,
): boolean {
  const newest = history[0];
  if (!newest) return false;
  const age = now.since(Temporal.Instant.from(newest.createdAt));
  return Temporal.Duration.compare(age, UNDO_WITHIN) < 0;
}
