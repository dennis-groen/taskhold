// A chore's or to-do's repeat rule and its due date change together (GLOSSARY.md: a repeating one
// always has a due date, and a fixed one is due on one of its fixed days). Adding one and changing
// it both go through here, by way of the same choices (components/RepeatChoices.tsx, DueChoices.tsx).
import {
  fixedDueOn,
  monthlyAround,
  monthWeekdayAround,
  sameRepeat,
  weeklyAround,
  type FixedRepeatInput,
  type RepeatInput,
} from "./repeat-rules.ts";

/** A repeat rule and due date, which change together. `dueOn: null` is "no date". */
export type RepeatAndDue = { repeat: RepeatInput | null; dueOn: string | null };

/**
 * A rule and due date being picked. `tried` holds what was picked before, newest first, so looking
 * at another rule and coming back changes nothing.
 */
export type RepeatDraft = RepeatAndDue & { tried: readonly RepeatAndDue[] };

/** The three ways to repeat, as the form offers them */
export type RepeatKind = "once" | "every" | "fixed";

/** How far a rolling repeat goes: up to a year, in days or weeks */
export const MAX_EVERY = { day: 365, week: 52 };

export function draftOf({ repeat, dueOn }: RepeatAndDue): RepeatDraft {
  return { repeat, dueOn, tried: [] };
}

export function repeatKind(repeat: RepeatInput | null): RepeatKind {
  if (!repeat) return "once";
  return repeat.kind === "fixed" ? "fixed" : "every";
}

/**
 * Switches between once, every so often and set days, back to the rule picked there before. The
 * first time, that's every week, or weekly on the due date's weekday (or today's).
 */
export function pickKind(draft: RepeatDraft, kind: RepeatKind, today: string): RepeatDraft {
  if (repeatKind(draft.repeat) === kind) return draft;
  if (kind === "once") return pickRepeat(draft, null, today);
  const before = draft.tried.find(({ repeat }) => repeatKind(repeat) === kind)?.repeat;
  const first: RepeatInput =
    kind === "fixed"
      ? weeklyAround(draft.dueOn ?? today)
      : { kind: "rolling", every: 1, unit: "week" };
  return pickRepeat(draft, before ?? first, today);
}

/** Switches set days between weekdays and a day of the month, back to what was picked before */
export function pickFixedUnit(
  draft: RepeatDraft,
  unit: FixedRepeatInput["unit"],
  today: string,
): RepeatDraft {
  const { repeat } = draft;
  if (repeat?.kind === "fixed" && repeat.unit === unit) return draft;
  const before = draft.tried.find(
    (one) => one.repeat?.kind === "fixed" && one.repeat.unit === unit,
  );
  const around = draft.dueOn ?? today;
  const first = unit === "month" ? monthlyAround(around) : weeklyAround(around);
  return pickRepeat(draft, before?.repeat ?? first, today);
}

/** Which day of the month a monthly rule names: a date ("the 1st") or a weekday ("first Monday") */
export type MonthlyOn = "date" | "weekday";

export function monthlyOn(repeat: FixedRepeatInput): MonthlyOn {
  return "weekday" in repeat ? "weekday" : "date";
}

/**
 * Switches a monthly rule between a date and a weekday, back to what was picked before. The first
 * time it's the due date said the other way, every as many months.
 */
export function pickMonthlyOn(draft: RepeatDraft, on: MonthlyOn, today: string): RepeatDraft {
  const { repeat } = draft;
  if (repeat?.kind === "fixed" && repeat.unit === "month" && monthlyOn(repeat) === on) return draft;
  const before = draft.tried.find(
    (one) =>
      one.repeat?.kind === "fixed" && one.repeat.unit === "month" && monthlyOn(one.repeat) === on,
  );
  const around = draft.dueOn ?? today;
  const first = on === "weekday" ? monthWeekdayAround(around) : monthlyAround(around);
  const every = repeat?.kind === "fixed" && repeat.unit === "month" ? repeat.every : 1;
  return pickRepeat(draft, before?.repeat ?? { ...first, every }, today);
}

/**
 * The rule the person picked (null for once), with the due date it takes:
 * - a rule picked before gets back the date it had, a late one included;
 * - switching from rolling to fixed starts on the rule's first fixed day from today, whatever date
 *   was there;
 * - otherwise a fixed rule keeps the due date while it's one of its days and not past, so a date
 *   picked before it repeats is where it starts, or moves to the first of its days from today;
 * - a rolling rule or once keeps the due date, or after set days, the one from before them. A
 *   rolling rule without one starts today.
 */
export function pickRepeat(
  { tried, ...current }: RepeatDraft,
  next: RepeatInput | null,
  today: string,
): RepeatDraft {
  const had = tried.find(({ repeat }) => sameRepeat(repeat, next));
  const others = tried.filter(({ repeat }) => !sameRepeat(repeat, current.repeat));
  return {
    repeat: next,
    dueOn: had ? (had.dueOn ?? (next && today)) : dueWith(next, current, tried, today),
    tried: [current, ...others],
  };
}

function dueWith(
  next: RepeatInput | null,
  current: RepeatAndDue,
  tried: readonly RepeatAndDue[],
  today: string,
): string | null {
  const wasFixed = current.repeat?.kind === "fixed";
  if (next?.kind === "fixed") {
    const wasRolling = repeatKind(current.repeat) === "every";
    return fixedDueOn(next, wasRolling ? null : current.dueOn, today);
  }
  const beforeFixed = wasFixed && tried.find(({ repeat }) => repeat?.kind !== "fixed");
  const { dueOn } = beforeFixed || current;
  return next ? (dueOn ?? today) : dueOn;
}

/**
 * A due date picked by hand. It holds whatever rule is looked at next, so the dates from before go;
 * a set-days rule takes it only when it's one of its days. One that repeats always has a date.
 */
export function pickDue(draft: RepeatDraft, picked: string | null, today: string): RepeatDraft {
  const { repeat } = draft;
  const tried = draft.tried.map((one) => ({
    repeat: one.repeat,
    dueOn: one.repeat?.kind === "fixed" ? fixedDueOn(one.repeat, picked, today) : picked,
  }));
  return { repeat, dueOn: picked ?? (repeat ? today : null), tried };
}

/** What's typed as "every N", or null when it isn't a whole number from 1 to `max` */
export function everyFrom(typed: string, max: number): number | null {
  if (!/^\d+$/.test(typed.trim())) return null;
  const every = Number(typed);
  return every >= 1 && every <= max ? every : null;
}
