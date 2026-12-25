// The schedule rules for chores: what marking one done, skipping it or putting it off does to its
// due date. The API applies them when it saves; the web app shows the result before the API
// answers. Both import this one file (the web app as @taskhold/api/chore-schedule), so the rule
// can't differ between them.
//
// It imports nothing at runtime (lint enforces it), so the web app bundles only this file.
//
// Due dates are Temporal.PlainDates: calendar days with no time or time zone, so adding days or
// weeks never trips over a daylight saving change. A rolling chore's next due date counts from the
// day it was done, not from when it was due, and a fixed chore drops the days it missed, so a
// household that falls behind doesn't come back to a pile of overdue chores.

/**
 * How a repeating chore comes back. Rolling: every so many days or weeks after it was done. A
 * rule saved before fixed repeats existed has no `kind`, and is rolling.
 */
export type RollingRule = { kind?: "rolling"; every: number; unit: "day" | "week" };

/**
 * Fixed: on set calendar days. Weekly rules fall on ISO weekdays (1 is Monday) every `every` weeks,
 * counted from the week of `anchor`, so the rhythm never drifts. Monthly rules fall on one day of
 * the month, 1 to 28, or -1 for the last day.
 */
export type FixedRule =
  | {
      kind: "fixed";
      unit: "week";
      every: number;
      days: readonly number[];
      anchor: Temporal.PlainDate;
    }
  | {
      kind: "fixed";
      unit: "month";
      every: 1;
      days: readonly [number];
      anchor: Temporal.PlainDate;
    };

export type RepeatRule = RollingRule | FixedRule;

/** What the rules need to know about a chore */
export type ChoreSchedule = {
  repeat: RepeatRule | null;
  /** A repeating chore always has one */
  dueOn: Temporal.PlainDate | null;
  /** The newest entry in its history: the day it was marked done or skipped */
  last: { on: Temporal.PlainDate; skipped: boolean } | null;
};

/** Only a one-off chore is ever done; a repeating one moves on to its next due date instead */
export function isDone(chore: ChoreSchedule): boolean {
  return chore.repeat === null && chore.last !== null && !chore.last.skipped;
}

export type MarkDone =
  /** Done already: today, for a repeating chore, or at all, for a one-off one */
  | { kind: "unchanged" }
  /** Goes in the history; the chore is due on `dueOn` from now */
  | { kind: "done"; dueOn: Temporal.PlainDate | null };

/**
 * Marking the chore done `today`. A rolling chore is next due one repeat after today. A fixed one is
 * next due on its first fixed day after its due date, or after today when it's late: doing it early
 * counts for the day it was due, and days missed while it was overdue are dropped (see
 * docs/adr/0002-fixed-repeats-are-anchored.md). Doing it again the same day changes nothing, so a
 * double tap or two people at once count once. A skip earlier the same day doesn't count: someone
 * may do it after all.
 */
export function markDone(chore: ChoreSchedule, today: Temporal.PlainDate): MarkDone {
  const { repeat, last } = chore;
  if (!repeat) return isDone(chore) ? UNCHANGED : { kind: "done", dueOn: chore.dueOn };
  if (last && !last.skipped && last.on.equals(today)) return UNCHANGED;
  if (repeat.kind === "fixed") {
    return { kind: "done", dueOn: nextFixedDay(repeat, later(chore.dueOn, today)) };
  }
  return { kind: "done", dueOn: addRepeat(today, repeat) };
}

export type Skip =
  /** Skipped already today */
  | { kind: "unchanged" }
  /** Only repeating chores can be skipped */
  | { kind: "not-repeating" }
  /** Goes in the history; the chore is due on `dueOn` from now */
  | { kind: "moved"; dueOn: Temporal.PlainDate };

/**
 * Skipping the chore this time: it moves one repeat on from its due date, or from today when it's
 * overdue, so skipping never leaves it overdue straight away. A fixed chore moves to its next fixed
 * day after that. Skipping twice the same day changes nothing.
 */
export function skip(chore: ChoreSchedule, today: Temporal.PlainDate): Skip {
  const { repeat, dueOn, last } = chore;
  if (!repeat || !dueOn) return { kind: "not-repeating" };
  if (last && last.skipped && last.on.equals(today)) return UNCHANGED;
  const from = later(dueOn, today);
  if (repeat.kind === "fixed") return { kind: "moved", dueOn: nextFixedDay(repeat, from) };
  return { kind: "moved", dueOn: addRepeat(from, repeat) };
}

/** Whether the chore can be put off to tomorrow: it isn't done, and it's due today or overdue */
export function canPutOff(chore: ChoreSchedule, today: Temporal.PlainDate): boolean {
  return (
    !isDone(chore) && chore.dueOn !== null && Temporal.PlainDate.compare(chore.dueOn, today) <= 0
  );
}

const UNCHANGED = { kind: "unchanged" } as const;

/** A monthly rule's day for the last day of the month, however long the month is */
export const LAST_DAY = -1;

/**
 * The first fixed day of the rule after `after`. Worked out, never searched for day by day: the API
 * asks this for every held chore each time the chores are read, and the next day can be a year away.
 */
export function nextFixedDay(rule: FixedRule, after: Temporal.PlainDate): Temporal.PlainDate {
  const from = after.add({ days: 1 });
  if (rule.unit === "month") {
    const [wanted] = rule.days;
    if (wanted === LAST_DAY) return from.with({ day: from.daysInMonth });
    const day = from.with({ day: wanted });
    return before(day, from) ? day.add({ months: 1 }) : day;
  }
  const days = rule.days.filter((day) => day >= 1 && day <= 7).toSorted((a, b) => a - b);
  const [first] = days;
  if (first === undefined) throw new RangeError("This repeat rule falls on no day.");
  const monday = mondayOf(from);
  // How many weeks past one of the rule's weeks `from` is; negative before the anchor
  const past = weeksBetween(rule.anchor, from) % rule.every;
  if (past === 0) {
    const left = days.find((day) => day >= from.dayOfWeek);
    if (left !== undefined) return monday.add({ days: left - 1 });
  }
  const weeks = past < 0 ? -past : rule.every - past;
  return monday.add({ days: weeks * 7 + first - 1 });
}

/** Whether the rule falls on `day` */
export function isFixedDay(rule: FixedRule, day: Temporal.PlainDate): boolean {
  if (rule.unit === "month") {
    const [wanted] = rule.days;
    return day.day === (wanted === LAST_DAY ? day.daysInMonth : wanted);
  }
  if (!rule.days.includes(day.dayOfWeek)) return false;
  return weeksBetween(rule.anchor, day) % rule.every === 0;
}

/** How many calendar weeks (from Monday) `b` is after `a` */
function weeksBetween(a: Temporal.PlainDate, b: Temporal.PlainDate): number {
  return mondayOf(a).until(mondayOf(b)).days / 7;
}

function mondayOf(day: Temporal.PlainDate): Temporal.PlainDate {
  return day.subtract({ days: day.dayOfWeek - 1 });
}

function later(a: Temporal.PlainDate | null, b: Temporal.PlainDate): Temporal.PlainDate {
  return a && Temporal.PlainDate.compare(a, b) > 0 ? a : b;
}

function addRepeat(date: Temporal.PlainDate, { every, unit }: RollingRule): Temporal.PlainDate {
  return date.add(unit === "week" ? { weeks: every } : { days: every });
}

/**
 * A stretch of days, first to last, when the members on it are away (GLOSSARY.md: Away). Days are
 * the household's plain dates, like due dates.
 */
export type Trip = {
  firstDay: Temporal.PlainDate;
  lastDay: Temporal.PlainDate;
  memberIds: readonly string[];
};

/** What holding needs to know about a chore */
export type HeldChore = Pick<ChoreSchedule, "repeat" | "dueOn"> & { assigneeId: string | null };

export type Held = {
  /** The day the chore actually comes due: its own due date, unless it's held */
  dueOn: Temporal.PlainDate | null;
  /** Whether a trip that hasn't ended yet holds it */
  held: boolean;
  /**
   * While it's held: the first day of the time away that holds it. A due date from then until
   * `dueOn` would be held too, as would any before it once that day has come.
   */
  heldFrom: Temporal.PlainDate | null;
};

/**
 * When the chore comes due, given the household's trips (docs/adr/0007). It waits for the people
 * it's for: its assignee, or, for a chore assigned to nobody (or to someone who has left), every
 * member. While they're all away it's held, and a chore due by their last day away (overdue ones
 * included, once the trip has started) comes back due on their first day home, a fixed one on its
 * first fixed day from then. The stored due date stays as the repeat rule set it.
 */
export function heldDueOn(
  chore: HeldChore,
  household: { trips: readonly Trip[]; memberIds: readonly string[]; today: Temporal.PlainDate },
): Held {
  const { trips, memberIds, today } = household;
  const people =
    chore.assigneeId && memberIds.includes(chore.assigneeId) ? [chore.assigneeId] : memberIds;
  let dueOn = chore.dueOn;
  let held = false;
  let heldFrom: Temporal.PlainDate | null = null;
  if (!dueOn || people.length === 0) return { dueOn, held, heldFrom };

  for (const away of awayTogether(people, trips)) {
    const inIt = before(dueOn, away.lastDay, true) && !before(dueOn, away.firstDay);
    const overdueWhenLeft = before(dueOn, away.firstDay) && !before(today, away.firstDay);
    if (!inIt && !overdueWhenLeft) continue;
    dueOn = comeBack(chore.repeat, away.lastDay);
    held = !before(away.lastDay, today);
    heldFrom = held ? away.firstDay : null;
  }
  return { dueOn, held, heldFrom };
}

/**
 * Whether a held chore's next due date (after marking it done or skipping it on `today`) is held
 * by the same time away, so it too comes due on the day home the chore is shown on now: a date
 * from the first day away, or any before it once that day has come, earlier than the day home
 */
export function heldAgain(
  shown: { dueOn: Temporal.PlainDate | null; heldFrom: Temporal.PlainDate | null },
  next: Temporal.PlainDate,
  today: Temporal.PlainDate,
): boolean {
  const { dueOn: home, heldFrom } = shown;
  if (!home || !heldFrom || !before(next, home)) return false;
  return !before(next, heldFrom) || !before(today, heldFrom);
}

/** A stretch of days, first to last */
type Days = { firstDay: Temporal.PlainDate; lastDay: Temporal.PlainDate };

/**
 * The runs of days, in order, when every one of `people` is away. Compares the trips' ends and never
 * lists their days: trips can be a year long, and this runs for every chore on every read.
 */
function awayTogether(people: readonly string[], trips: readonly Trip[]): Days[] {
  return people
    .map((person) => joined(trips.filter(({ memberIds }) => memberIds.includes(person))))
    .reduce((together, theirs) => overlaps(together, theirs));
}

/** The stretches in order, with ones that overlap or follow on from each other made one */
function joined(stretches: readonly Days[]): Days[] {
  const runs: Days[] = [];
  const inOrder = stretches.toSorted((a, b) => Temporal.PlainDate.compare(a.firstDay, b.firstDay));
  for (const { firstDay, lastDay } of inOrder) {
    const run = runs.at(-1);
    if (run && before(firstDay, run.lastDay.add({ days: 1 }), true)) {
      run.lastDay = later(run.lastDay, lastDay);
    } else {
      runs.push({ firstDay, lastDay });
    }
  }
  return runs;
}

/** The days in both `a` and `b`, each a list of separate runs in order */
function overlaps(a: readonly Days[], b: readonly Days[]): Days[] {
  const both: Days[] = [];
  let i = 0;
  let j = 0;
  for (;;) {
    const x = a[i];
    const y = b[j];
    if (!x || !y) return both;
    const firstDay = later(x.firstDay, y.firstDay);
    const xEndsFirst = before(x.lastDay, y.lastDay);
    const lastDay = xEndsFirst ? x.lastDay : y.lastDay;
    if (before(firstDay, lastDay, true)) both.push({ firstDay, lastDay });
    if (xEndsFirst) i++;
    else j++;
  }
}

/** The day a held chore comes due once they're home: the day after `lastDay`, or a fixed day */
function comeBack(repeat: RepeatRule | null, lastDay: Temporal.PlainDate): Temporal.PlainDate {
  return repeat?.kind === "fixed" ? nextFixedDay(repeat, lastDay) : lastDay.add({ days: 1 });
}

/** Whether `a` is before `b` (or the same day, with `orSame`) */
function before(a: Temporal.PlainDate, b: Temporal.PlainDate, orSame = false): boolean {
  const order = Temporal.PlainDate.compare(a, b);
  return orSame ? order <= 0 : order < 0;
}
