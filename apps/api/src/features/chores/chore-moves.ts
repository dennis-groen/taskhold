// What marking a chore done, skipping it, putting it off and taking back its newest tick or skip do
// once the change arrives, including one that arrives late, after the chore moved on without the
// device knowing. The chores service turns a chore as it reads it into a ChoreState and the answer
// into writes; the web app's chore-actions.ts turns a `Chore` into the same state and the answer
// into what it shows before the API answers. Both import this one file (the web app as
// @taskhold/api/chore-moves), so a late case can't be decided one way on the phone and another on
// the API. What the web app doesn't know yet is a visible input: it passes no `lastOn`, and
// `lastFrom` null.
//
// Its only import at runtime is chore-schedule.ts, itself a file the web app bundles (lint enforces
// it). Every function is pure: it's handed `today` rather than reading the clock.
import {
  changedSince,
  heldAgain,
  markDone,
  movedSince,
  skip,
  unseenOn,
  type ChoreSchedule,
} from "../chores/chore-schedule.ts";

/** A chore as these rules see it */
export type ChoreState = {
  /** As the repeat rule set it */
  stored: ChoreSchedule;
  /** As sent: a held chore is due on its day home (ADR 0007) */
  shown: ChoreSchedule;
  /** While time away holds it: the first day of that time away */
  heldFrom: Temporal.PlainDate | null;
  /** The due date the newest tick or skip moved it from. Known to the API; the app passes null */
  lastFrom: Temporal.PlainDate | null;
};

export type Tick =
  /** Ticked or skipped on a later day: a tick that waited offline, or from another time zone */
  | { kind: "overtaken" }
  /** Done today already, or a one-off chore that's done */
  | { kind: "unchanged" }
  /** Goes in the history: due on `dueOn` from now, and shown due on `shownDueOn` */
  | { kind: "done"; dueOn: Temporal.PlainDate | null; shownDueOn: Temporal.PlainDate | null };

/**
 * Marking the chore done on `today`, `lastOn` being the day of the newest tick or skip the device
 * showed (undefined from older apps). After a housemate's skip today that the device never saw, it
 * counts for the time that was skipped, not the one after.
 */
export function tick(
  chore: ChoreState,
  today: Temporal.PlainDate,
  lastOn?: Temporal.PlainDate | null,
): Tick {
  const { shown, lastFrom } = chore;
  if (movedSince(shown, today)) return OVERTAKEN;
  const skippedFrom = shown.last?.skipped && unseenOn(shown, today, lastOn) ? lastFrom : null;
  const done = markDone(skippedFrom ? { ...shown, dueOn: skippedFrom } : shown, today);
  if (done.kind === "unchanged") return UNCHANGED;
  return {
    kind: "done",
    dueOn: done.dueOn,
    shownDueOn: done.dueOn && shownAfter(chore, done.dueOn, today),
  };
}

export type SkipTime =
  /** Only repeating chores can be skipped */
  | { kind: "not-repeating" }
  /** Ticked or skipped on a later day, or today without the device knowing */
  | { kind: "overtaken" }
  /** Skipped today already */
  | { kind: "unchanged" }
  /** Goes in the history: due on `dueOn` from now, and shown due on `shownDueOn` */
  | { kind: "moved"; dueOn: Temporal.PlainDate; shownDueOn: Temporal.PlainDate };

/**
 * Skipping the chore this time on `today`, `lastOn` as for tick. A skip after a tick or skip today
 * the device never saw does nothing: that time is dealt with already.
 */
export function skipTime(
  chore: ChoreState,
  today: Temporal.PlainDate,
  lastOn?: Temporal.PlainDate | null,
): SkipTime {
  const { shown } = chore;
  const skipped = skip(shown, today);
  if (skipped.kind === "not-repeating") return skipped;
  if (movedSince(shown, today) || unseenOn(shown, today, lastOn)) return OVERTAKEN;
  if (skipped.kind === "unchanged") return UNCHANGED;
  return {
    kind: "moved",
    dueOn: skipped.dueOn,
    shownDueOn: shownAfter(chore, skipped.dueOn, today),
  };
}

/**
 * Whether a put-off, or its Undo, made against `seen` arrives after the chore moved on. The device
 * saw a held chore's day home, while the date it was just put off to is the stored one, so either
 * will do. False without `ifDueOn` (older apps).
 */
export function lateMove(
  { stored, shown }: Pick<ChoreState, "stored" | "shown">,
  { ifDueOn, ifLastOn }: { ifDueOn?: Temporal.PlainDate; ifLastOn?: Temporal.PlainDate | null },
): boolean {
  if (!ifDueOn) return false;
  const seen = { dueOn: ifDueOn.toString(), lastOn: ifLastOn?.toString() ?? null };
  return changedSince(stored, seen) && changedSince(shown, seen);
}

export type TakeBack =
  /** `entryId` isn't the newest entry: someone did or skipped it since, or took it back already */
  | { kind: "overtaken" }
  | { kind: "nothing-to-undo" }
  /** dueOn null: leave the due date (one-off, no previous date, or changed by hand since) */
  | { kind: "taken-back"; entryId: string; dueOn: Temporal.PlainDate | null };

/**
 * Taking back the chore's newest tick or skip, `entryId` naming the one meant (older apps don't). A
 * repeating chore goes back to the date it had before, unless that's unknown or someone changed the
 * date since: it must keep one, and a date set by hand stays.
 */
export function takeBack(
  chore: {
    repeats: boolean;
    /** As stored */
    dueOn: Temporal.PlainDate | null;
    latest: {
      id: string;
      previousDueOn: Temporal.PlainDate | null;
      nextDueOn: Temporal.PlainDate | null;
    } | null;
  },
  entryId?: string,
): TakeBack {
  const { repeats, dueOn, latest } = chore;
  if (entryId && latest?.id !== entryId) return OVERTAKEN;
  if (!latest) return { kind: "nothing-to-undo" };
  const changedByHand = latest.nextDueOn !== null && !dueOn?.equals(latest.nextDueOn);
  const putBack = repeats && !changedByHand ? latest.previousDueOn : null;
  return { kind: "taken-back", entryId: latest.id, dueOn: putBack };
}

/** `next`, or the held chore's day home when the same time away would hold that date too */
function shownAfter(
  { shown, heldFrom }: ChoreState,
  next: Temporal.PlainDate,
  today: Temporal.PlainDate,
): Temporal.PlainDate {
  return (heldAgain({ dueOn: shown.dueOn, heldFrom }, next, today) && shown.dueOn) || next;
}

const OVERTAKEN = { kind: "overtaken" } as const;
const UNCHANGED = { kind: "unchanged" } as const;
