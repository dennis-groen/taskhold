import {
  fixedDueOn,
  monthlyAround,
  monthWeekdayAround,
  sameRepeat,
  weeklyAround,
  type FixedRepeatInput,
  type RepeatInput,
} from "./repeat-rules.ts";

export type RepeatAndDue = { repeat: RepeatInput | null; dueOn: string | null };

export type RepeatDraft = RepeatAndDue & { tried: readonly RepeatAndDue[] };

export type RepeatKind = "once" | "every" | "fixed";

export const MAX_EVERY = { day: 365, week: 52 };

export function draftOf({ repeat, dueOn }: RepeatAndDue): RepeatDraft {
  return { repeat, dueOn, tried: [] };
}

export function repeatKind(repeat: RepeatInput | null): RepeatKind {
  if (!repeat) return "once";
  return repeat.kind === "fixed" ? "fixed" : "every";
}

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

export type MonthlyOn = "date" | "weekday";

export function monthlyOn(repeat: FixedRepeatInput): MonthlyOn {
  return "weekday" in repeat ? "weekday" : "date";
}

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

export function pickDue(draft: RepeatDraft, picked: string | null, today: string): RepeatDraft {
  const { repeat } = draft;
  const tried = draft.tried.map((one) => ({
    repeat: one.repeat,
    dueOn: one.repeat?.kind === "fixed" ? fixedDueOn(one.repeat, picked, today) : picked,
  }));
  return { repeat, dueOn: picked ?? (repeat ? today : null), tried };
}

export function everyFrom(typed: string, max: number): number | null {
  if (!/^\d+$/.test(typed.trim())) return null;
  const every = Number(typed);
  return every >= 1 && every <= max ? every : null;
}
