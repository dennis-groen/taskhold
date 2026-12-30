import {
  isFixedDay,
  LAST_DAY,
  LAST_WEEK,
  type MonthWeek,
  type RepeatRule,
} from "@taskhold/api/chore-schedule";

import type { api, InferRequestType, InferResponseType } from "@/lib/api.ts";
import { today } from "@/lib/dates.ts";

export type Repeat = NonNullable<
  InferResponseType<typeof api.todos.$get, 200>["todos"][number]["repeat"]
>;
export type RepeatInput = NonNullable<InferRequestType<typeof api.todos.$post>["json"]["repeat"]>;
export type FixedRepeatInput = Extract<RepeatInput, { kind: "fixed" }>;

export const MONTH_WEEKS: readonly MonthWeek[] = [1, 2, 3, 4, LAST_WEEK];

export function ruleOf(repeat: Repeat): RepeatRule {
  return repeat.kind === "fixed"
    ? { ...repeat, anchor: Temporal.PlainDate.from(repeat.anchor) }
    : { kind: "rolling", every: repeat.every, unit: repeat.unit };
}

export function anchored(repeat: RepeatInput | null, dueOn: string | null): Repeat | null {
  if (!repeat) return null;
  if (repeat.kind === "fixed") return { ...repeat, anchor: dueOn ?? today() };
  return { kind: "rolling", every: repeat.every, unit: repeat.unit };
}

export function repeatLabel(repeat: RepeatInput): string {
  if (repeat.kind === "fixed") return fixedLabel(repeat);
  const { every, unit } = repeat;
  if (every === 1) return unit === "week" ? "Every week" : "Every day";
  return `Every ${every} ${unit}s`;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function weekdayName(day: number): string {
  return WEEKDAYS[day - 1] ?? "";
}

function fixedLabel(repeat: FixedRepeatInput): string {
  if (repeat.unit === "month") {
    const often = repeat.every === 1 ? "Monthly" : `Every ${repeat.every} months`;
    if ("days" in repeat) return `${often} on the ${monthDayName(repeat.days[0])}`;
    const day = `${monthWeekName(repeat.week)} ${weekdayName(repeat.weekday)}`;
    return repeat.every === 1 ? `${often} on the ${day}` : `${often}, ${day}`;
  }
  const { every, days } = repeat;
  if (every === 1 && days.length === 7) return "Every day";
  const names = new Intl.ListFormat("en-GB", { type: "conjunction" }).format(days.map(weekdayName));
  if (every === 1) return `Every ${names}`;
  if (every === 2) return `Every other ${names}`;
  return `Every ${every} weeks on ${names}`;
}

export function monthDayName(day: number): string {
  if (day === LAST_DAY) return "last day";
  const tens = day % 100;
  const suffix =
    tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[day % 10] ?? "th");
  return `${day}${suffix}`;
}

export function monthWeekName(week: MonthWeek): string {
  return { 1: "first", 2: "second", 3: "third", 4: "fourth", [LAST_WEEK]: "last" }[week];
}

export function fixedDayChoices(rule: FixedRepeatInput, from: string, count: number): string[] {
  const choices: string[] = [];
  let day = Temporal.PlainDate.from(from);
  for (let tries = 0; choices.length < count && tries < 366; tries++) {
    if (isFixedDay({ ...rule, anchor: day }, day)) choices.push(day.toString());
    day = day.add({ days: 1 });
  }
  return choices;
}

export function weeklyAround(date: string): FixedRepeatInput {
  return { kind: "fixed", unit: "week", every: 1, days: [Temporal.PlainDate.from(date).dayOfWeek] };
}

export function monthWeekdayAround(date: string): FixedRepeatInput {
  const { day, dayOfWeek } = Temporal.PlainDate.from(date);
  const week = MONTH_WEEKS[Math.ceil(day / 7) - 1] ?? LAST_WEEK;
  return { kind: "fixed", unit: "month", every: 1, week, weekday: dayOfWeek };
}

export function monthlyAround(date: string): FixedRepeatInput {
  const { day } = Temporal.PlainDate.from(date);
  return { kind: "fixed", unit: "month", every: 1, days: [day <= 28 ? day : LAST_DAY] };
}

export function fixedDueOn(rule: FixedRepeatInput, dueOn: string | null, from: string): string {
  if (dueOn && dueOn >= from) {
    const day = Temporal.PlainDate.from(dueOn);
    if (isFixedDay({ ...rule, anchor: day }, day)) return dueOn;
  }
  return fixedDayChoices(rule, from, 1)[0] ?? from;
}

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

export function repeatChange(
  before: { repeat?: RepeatInput | null; dueOn: string | null },
  input: { repeat: RepeatInput | null; dueOn: string | null },
): { repeat?: RepeatInput | null } {
  const was = before.repeat ?? null;
  const movedFixed = input.repeat?.kind === "fixed" && input.dueOn !== before.dueOn;
  return movedFixed || !sameRepeat(input.repeat, was) ? { repeat: input.repeat } : {};
}
