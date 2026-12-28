// Repeat rules as the web app picks, compares and words them, for chores and to-dos. What a rule does
// to a due date comes from the API (@taskhold/api/chore-schedule).
import {
  isFixedDay,
  LAST_DAY,
  LAST_WEEK,
  type MonthWeek,
  type RepeatRule,
} from "@taskhold/api/chore-schedule";

import type { api, InferRequestType, InferResponseType } from "@/lib/api.ts";
import { today } from "@/lib/dates.ts";

/** A repeat rule as the API answers with it: a fixed one carries its anchor */
export type Repeat = NonNullable<
  InferResponseType<typeof api.todos.$get, 200>["todos"][number]["repeat"]
>;
/** A repeat rule as it's sent: a fixed one is anchored on the due date it's sent with */
export type RepeatInput = NonNullable<InferRequestType<typeof api.todos.$post>["json"]["repeat"]>;
export type FixedRepeatInput = Extract<RepeatInput, { kind: "fixed" }>;

/** The weeks of a month a monthly weekday can fall in, in order */
export const MONTH_WEEKS: readonly MonthWeek[] = [1, 2, 3, 4, LAST_WEEK];

/** The rule as chore-schedule.ts takes it, with a fixed rule's anchor as a calendar day */
export function ruleOf(repeat: Repeat): RepeatRule {
  return repeat.kind === "fixed"
    ? { ...repeat, anchor: Temporal.PlainDate.from(repeat.anchor) }
    : { kind: "rolling", every: repeat.every, unit: repeat.unit };
}

/**
 * The rule as the API will answer with it once it's saved with `dueOn`: a fixed rule is anchored
 * on it, and a rule from an app older than fixed repeats is rolling
 */
export function anchored(repeat: RepeatInput | null, dueOn: string | null): Repeat | null {
  if (!repeat) return null;
  if (repeat.kind === "fixed") return { ...repeat, anchor: dueOn ?? today() };
  return { kind: "rolling", every: repeat.every, unit: repeat.unit };
}

/**
 * "Every day", "Every 3 days", "Every week", "Every 2 weeks" for a rolling rule; "Every Mon and
 * Thu", "Every other Tue", "Every 3 weeks on Fri", "Monthly on the 1st", "Every 3 months, last
 * Fri" for a fixed one
 */
export function repeatLabel(repeat: RepeatInput): string {
  if (repeat.kind === "fixed") return fixedLabel(repeat);
  const { every, unit } = repeat;
  if (every === 1) return unit === "week" ? "Every week" : "Every day";
  return `Every ${every} ${unit}s`;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** "Mon", for an ISO weekday (1 is Monday) */
export function weekdayName(day: number): string {
  return WEEKDAYS[day - 1] ?? "";
}

function fixedLabel(repeat: FixedRepeatInput): string {
  if (repeat.unit === "month") {
    const often = repeat.every === 1 ? "Monthly" : `Every ${repeat.every} months`;
    if ("days" in repeat) return `${often} on the ${monthDayName(repeat.days[0])}`;
    const day = `${monthWeekName(repeat.week)} ${weekdayName(repeat.weekday)}`;
    // Shorter past every month, or it wouldn't fit a phone's row
    return repeat.every === 1 ? `${often} on the ${day}` : `${often}, ${day}`;
  }
  const { every, days } = repeat;
  if (every === 1 && days.length === 7) return "Every day";
  const names = new Intl.ListFormat("en-GB", { type: "conjunction" }).format(days.map(weekdayName));
  if (every === 1) return `Every ${names}`;
  if (every === 2) return `Every other ${names}`;
  return `Every ${every} weeks on ${names}`;
}

/** "1st", "22nd", "last day", for a monthly rule's day */
export function monthDayName(day: number): string {
  if (day === LAST_DAY) return "last day";
  const tens = day % 100;
  const suffix =
    tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[day % 10] ?? "th");
  return `${day}${suffix}`;
}

/** "first", "fourth", "last", for a monthly weekday's week */
export function monthWeekName(week: MonthWeek): string {
  return { 1: "first", 2: "second", 3: "third", 4: "fourth", [LAST_WEEK]: "last" }[week];
}

/**
 * The first `count` days on or after `from` a fixed rule could start on. Any of them can be its
 * first due date, which then anchors the weeks or months an "every N" rule falls in.
 */
export function fixedDayChoices(rule: FixedRepeatInput, from: string, count: number): string[] {
  const choices: string[] = [];
  let day = Temporal.PlainDate.from(from);
  // A year covers every rule; the bound only keeps a rule with no days from looping
  for (let tries = 0; choices.length < count && tries < 366; tries++) {
    if (isFixedDay({ ...rule, anchor: day }, day)) choices.push(day.toString());
    day = day.add({ days: 1 });
  }
  return choices;
}

/** Every week on the weekday of `date`: where a new fixed rule starts */
export function weeklyAround(date: string): FixedRepeatInput {
  return { kind: "fixed", unit: "week", every: 1, days: [Temporal.PlainDate.from(date).dayOfWeek] };
}

/**
 * Monthly on the weekday of `date`, as it falls in its month: the first Monday, or the last one
 * when it's the fifth
 */
export function monthWeekdayAround(date: string): FixedRepeatInput {
  const { day, dayOfWeek } = Temporal.PlainDate.from(date);
  const week = MONTH_WEEKS[Math.ceil(day / 7) - 1] ?? LAST_WEEK;
  return { kind: "fixed", unit: "month", every: 1, week, weekday: dayOfWeek };
}

/** Monthly on the day of `date`, or on the last day when that's past the 28th */
export function monthlyAround(date: string): FixedRepeatInput {
  const { day } = Temporal.PlainDate.from(date);
  return { kind: "fixed", unit: "month", every: 1, days: [day <= 28 ? day : LAST_DAY] };
}

/**
 * The due date a fixed rule is set with: `dueOn` when it's one of the rule's days and not before
 * `from` (today), otherwise the rule's first day from `from`
 */
export function fixedDueOn(rule: FixedRepeatInput, dueOn: string | null, from: string): string {
  if (dueOn && dueOn >= from) {
    const day = Temporal.PlainDate.from(dueOn);
    if (isFixedDay({ ...rule, anchor: day }, day)) return dueOn;
  }
  return fixedDayChoices(rule, from, 1)[0] ?? from;
}

/** Whether two rules are the same, a fixed rule's anchor aside */
export function sameRepeat(a: RepeatInput | null, b: RepeatInput | null): boolean {
  if (!a || !b) return a === b;
  return (
    kindOf(a) === kindOf(b) && a.every === b.every && a.unit === b.unit && daysOf(a) === daysOf(b)
  );
}

function kindOf(rule: RepeatInput): "rolling" | "fixed" {
  return rule.kind ?? "rolling";
}

function daysOf(rule: RepeatInput): string {
  if (rule.kind !== "fixed") return "";
  return "days" in rule ? rule.days.join() : `${rule.week}/${rule.weekday}`;
}

/**
 * The rule to send for an edit, when it needs sending. A fixed rule moved to another of its days
 * starts its rhythm there, so it's sent again to be anchored anew. Putting something off moves only
 * its date, and keeps the anchor.
 */
export function repeatChange(
  before: { repeat?: RepeatInput | null; dueOn: string | null },
  input: { repeat: RepeatInput | null; dueOn: string | null },
): { repeat?: RepeatInput | null } {
  // One saved on the device by an app from before to-dos repeated has no `repeat` at all
  const was = before.repeat ?? null;
  const movedFixed = input.repeat?.kind === "fixed" && input.dueOn !== before.dueOn;
  return movedFixed || !sameRepeat(input.repeat, was) ? { repeat: input.repeat } : {};
}
