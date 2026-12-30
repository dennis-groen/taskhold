import {
  changedSince,
  heldAgain,
  markDone,
  movedSince,
  skip,
  unseenOn,
  type ChoreSchedule,
} from "../chores/chore-schedule.ts";

export type ChoreState = {
  stored: ChoreSchedule;
  shown: ChoreSchedule;
  heldFrom: Temporal.PlainDate | null;
  lastFrom: Temporal.PlainDate | null;
};

export type Tick =
  | { kind: "overtaken" }
  | { kind: "unchanged" }
  | { kind: "done"; dueOn: Temporal.PlainDate | null; shownDueOn: Temporal.PlainDate | null };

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
  | { kind: "not-repeating" }
  | { kind: "overtaken" }
  | { kind: "unchanged" }
  | { kind: "moved"; dueOn: Temporal.PlainDate; shownDueOn: Temporal.PlainDate };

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

export function lateMove(
  { stored, shown }: Pick<ChoreState, "stored" | "shown">,
  { ifDueOn, ifLastOn }: { ifDueOn?: Temporal.PlainDate; ifLastOn?: Temporal.PlainDate | null },
): boolean {
  if (!ifDueOn) return false;
  const seen = { dueOn: ifDueOn.toString(), lastOn: ifLastOn?.toString() ?? null };
  return changedSince(stored, seen) && changedSince(shown, seen);
}

export type TakeBack =
  | { kind: "overtaken" }
  | { kind: "nothing-to-undo" }
  | { kind: "taken-back"; entryId: string; dueOn: Temporal.PlainDate | null };

export function takeBack(
  chore: {
    repeats: boolean;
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

function shownAfter(
  { shown, heldFrom }: ChoreState,
  next: Temporal.PlainDate,
  today: Temporal.PlainDate,
): Temporal.PlainDate {
  return (heldAgain({ dueOn: shown.dueOn, heldFrom }, next, today) && shown.dueOn) || next;
}

const OVERTAKEN = { kind: "overtaken" } as const;
const UNCHANGED = { kind: "unchanged" } as const;
