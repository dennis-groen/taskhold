// A repeat rule to and from the columns that hold it (repeatColumns in chores.table.ts), for chores
// and to-dos alike, and what an app from before some rules existed is told in their place.
import { LAST_DAY, LAST_WEEK, type RepeatRule } from "./chore-schedule.ts";
import type { OlderRepeat, Repeat, RepeatInput } from "./chores.schema.ts";
import type { chore } from "./chores.table.ts";

export type RepeatColumns = Pick<
  typeof chore.$inferSelect,
  "repeatEvery" | "repeatUnit" | "repeatKind" | "repeatDays" | "repeatWeek" | "repeatAnchor"
>;

/** The repeat rule, from its columns */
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
  // A month is only ever fixed (repeatChecks)
  return unit === "month" ? null : { kind: "rolling", every, unit };
}

/** The columns that hold a repeat rule. A fixed rule is anchored on `anchor`, one of its days. */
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

/** Where a rule that's stored or made up already has its anchor; null for one without */
export function anchorOf(repeat: Repeat | RepeatRule | null): Temporal.PlainDate | null {
  return repeat?.kind === "fixed" ? repeat.anchor : null;
}

/**
 * The rule as an app from before monthly weekdays and every few months can show it. It can't say
 * either, and would show "first Monday" as a day of the month, so it gets a plain "Every 4 weeks"
 * or "Every 13 weeks": about as often, naming no day. The due date beside it is the real one; the next date that app works
 * out itself, under Mark done, is only about right until the API answers.
 */
export function olderRepeat(repeat: Repeat | null): OlderRepeat | null {
  if (repeat?.kind !== "fixed" || repeat.unit !== "month") return repeat;
  const { every } = repeat;
  if (every === 1 && "days" in repeat) return { ...repeat, every };
  return { kind: "rolling", every: Math.round((every * 52) / 12), unit: "week" };
}

/** The column as one of the weeks a rule can have; the check keeps anything else out */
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
