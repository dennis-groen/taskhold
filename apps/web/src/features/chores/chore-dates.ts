// Chore dates as the web app shows them. The schedule rules themselves come from the API
// (@taskhold/api/chore-schedule); general date helpers (due groups and labels) live in lib/dates.ts.
import {
  isFixedDay,
  LAST_DAY,
  type ChoreSchedule,
  type RepeatRule,
} from "@taskhold/api/chore-schedule";

import { today } from "@/lib/dates.ts";

import type { Chore, FixedRepeatInput, Repeat, RepeatInput } from "./chores.api.ts";
import { m } from "@/paraglide/messages.js";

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
  if (every === 1) return unit === "week" ? m.chores_every_week() : m.chores_every_day();
  return unit === "week"
    ? m.chores_every_n_weeks({ count: every })
    : m.chores_every_n_days({ count: every });
}

// A Monday, so day 1 to 7 of its week are Monday to Sunday as ISO numbers them
const A_MONDAY = Temporal.PlainDate.from("2024-01-01");

/** "Mon" (or "Monday" when `long`), for an ISO weekday (1 is Monday) */
export function weekdayName(day: number, width: "short" | "long" = "short"): string {
  return A_MONDAY.add({ days: day - 1 }).toLocaleString("en-GB", { weekday: width });
}

function fixedLabel(repeat: FixedRepeatInput): string {
  if (repeat.unit === "month") return m.chores_monthly_on({ day: monthDayName(repeat.days[0]) });
  const { every, days } = repeat;
  if (every === 1 && days.length === 7) return m.chores_every_day();
  const names = new Intl.ListFormat("en-GB", { type: "conjunction" }).format(
    days.map((day) => weekdayName(day)),
  );
  if (every === 1) return m.chores_every_weekdays({ days: names });
  if (every === 2) return m.chores_every_other_weekdays({ days: names });
  return m.chores_every_n_weeks_on({ count: every, days: names });
}

/** "1st", "22nd", "last day", for a monthly rule's day */
export function monthDayName(day: number): string {
  if (day === LAST_DAY) return m.chores_last_day();
  return m.chores_month_day({ day });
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
