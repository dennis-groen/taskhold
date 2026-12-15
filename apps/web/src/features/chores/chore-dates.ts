// Chore dates as the web app shows them. The schedule rules themselves come from the API
// (@taskhold/api/chore-schedule); general date helpers (due groups and labels) live in lib/dates.ts.
import {
  isFixedDay,
  LAST_DAY,
  type ChoreSchedule,
  type RepeatRule,
} from "@taskhold/api/chore-schedule";

import { today } from "@/lib/dates.ts";
import { firstName, type PersonSummary } from "@/lib/shared-with.ts";

import type { Chore, FixedRepeatInput, Repeat, RepeatInput } from "./chores.api.ts";

/** A chore as the schedule rules see it: its dates as calendar days instead of the API's text */
export function scheduleOf({
  repeat,
  dueOn,
  lastCompletion,
}: Pick<Chore, "repeat" | "dueOn" | "lastCompletion">): ChoreSchedule {
  return {
    repeat: repeat && ruleOf(repeat),
    dueOn: dueOn === null ? null : Temporal.PlainDate.from(dueOn),
    last: lastCompletion && {
      on: Temporal.PlainDate.from(lastCompletion.completedOn),
      skipped: lastCompletion.skipped,
    },
  };
}

/** The rule as chore-schedule.ts takes it, with a fixed rule's anchor as a calendar day */
function ruleOf(repeat: Repeat): RepeatRule {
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
 * Thu", "Every other Tue", "Every 3 weeks on Fri", "Monthly on the 1st" for a fixed one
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
  if (repeat.unit === "month") return `Monthly on the ${monthDayName(repeat.days[0])}`;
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

/**
 * The first `count` days on or after `from` a fixed rule could start on. Any of them can be its
 * first due date, which then anchors which weeks an "every N weeks" rule falls in.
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
  return rule.kind === "fixed" ? rule.days.join() : "";
}

/**
 * A held chore's line (GLOSSARY.md: Held): whose return it waits for. "Waits until you're back",
 * "Waits until Sam's back", or for a chore nobody is assigned to, "Waits until you're all back"
 */
export function heldUntil(chore: { assignee: PersonSummary | null }, viewerId: string): string {
  return `Waits until ${whoIsBack(chore, viewerId)}`;
}

/** "you're back", "Sam's back" or "you're all back": the return a held chore waits for */
export function whoIsBack(chore: { assignee: PersonSummary | null }, viewerId: string): string {
  if (!chore.assignee) return "you're all back";
  if (chore.assignee.id === viewerId) return "you're back";
  return `${firstName(chore.assignee.name)}'s back`;
}

/** "tomorrow", "today", or "on Mon 22 Dec": a due label as it reads after a verb */
export function onDay(label: string): string {
  const mid = midSentence(label);
  return mid === label ? `on ${label}` : mid;
}

/** "Tomorrow" becomes "tomorrow" inside a sentence; a date like "Sat 5 Dec" keeps its capitals */
export function midSentence(label: string): string {
  return /^(Today|Tomorrow|Yesterday)$/.test(label) ? label.toLowerCase() : label;
}
