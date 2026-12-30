import { LAST_DAY, LAST_WEEK, type RepeatRule } from "./chore-schedule.ts";
import type { OlderRepeat, Repeat, RepeatInput } from "./chores.schema.ts";
import type { chore } from "./chores.table.ts";

export type RepeatColumns = Pick<
  typeof chore.$inferSelect,
  "repeatEvery" | "repeatUnit" | "repeatKind" | "repeatDays" | "repeatWeek" | "repeatAnchor"
>;

export function repeatOf(columns: RepeatColumns): Repeat | null {
  const { repeatEvery: every, repeatUnit: unit, repeatDays: days, repeatAnchor: anchor } = columns;
  if (every === null || unit === null) return null;
  if (columns.repeatKind === "fixed" && days && anchor) {
    if (unit !== "month") return { kind: "fixed", unit: "week", every, days, anchor };
    const [day = LAST_DAY] = days;
    const week = monthWeek(columns.repeatWeek);
    return week === null
      ? { kind: "fixed", unit, every, days: [day], anchor }
      : { kind: "fixed", unit, every, week, weekday: day, anchor };
  }
  return unit === "month" ? null : { kind: "rolling", every, unit };
}

export function repeatValues(
  repeat: RepeatInput | RepeatRule | null,
  anchor: Temporal.PlainDate | null,
): RepeatColumns {
  if (repeat?.kind !== "fixed") {
    return {
      repeatEvery: repeat?.every ?? null,
      repeatUnit: repeat?.unit ?? null,
      repeatKind: "rolling",
      repeatDays: null,
      repeatWeek: null,
      repeatAnchor: null,
    };
  }
  return {
    repeatEvery: repeat.every,
    repeatUnit: repeat.unit,
    repeatKind: "fixed",
    repeatDays: "days" in repeat ? [...repeat.days] : [repeat.weekday],
    repeatWeek: "days" in repeat ? null : repeat.week,
    repeatAnchor: anchor,
  };
}

export function anchorOf(repeat: Repeat | RepeatRule | null): Temporal.PlainDate | null {
  return repeat?.kind === "fixed" ? repeat.anchor : null;
}

export function olderRepeat(repeat: Repeat | null): OlderRepeat | null {
  if (repeat?.kind !== "fixed" || repeat.unit !== "month") return repeat;
  const { every } = repeat;
  if (every === 1 && "days" in repeat) return { ...repeat, every };
  return { kind: "rolling", every: Math.round((every * 52) / 12), unit: "week" };
}

function monthWeek(week: number | null) {
  switch (week) {
    case 1:
    case 2:
    case 3:
    case 4:
    case LAST_WEEK:
      return week;
    case null:
    default:
      return null;
  }
}
