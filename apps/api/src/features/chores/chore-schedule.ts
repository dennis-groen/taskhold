export type RollingRule = { kind?: "rolling"; every: number; unit: "day" | "week" };

export type FixedRule =
  | {
      kind: "fixed";
      unit: "week";
      every: number;
      days: readonly number[];
      anchor: Temporal.PlainDate;
    }
  | MonthlyRule;

type MonthlyRule = {
  kind: "fixed";
  unit: "month";
  every: number;
  anchor: Temporal.PlainDate;
} & ({ days: readonly [number] } | { week: MonthWeek; weekday: number });

export type MonthWeek = 1 | 2 | 3 | 4 | -1;

export type RepeatRule = RollingRule | FixedRule;

export type ChoreSchedule = {
  repeat: RepeatRule | null;
  dueOn: Temporal.PlainDate | null;
  last: { on: Temporal.PlainDate; skipped: boolean } | null;
};

export function isDone(chore: ChoreSchedule): boolean {
  return chore.repeat === null && chore.last !== null && !chore.last.skipped;
}

function standing({ dueOn, last }: ChoreSchedule): ChoreSchedule["last"] {
  return last && dueOn && before(dueOn, last.on, true) ? null : last;
}

export function movedSince(chore: ChoreSchedule, today: Temporal.PlainDate): boolean {
  const last = standing(chore);
  return last !== null && before(today, last.on);
}

export function unseenOn(
  chore: ChoreSchedule,
  today: Temporal.PlainDate,
  lastOn: Temporal.PlainDate | null | undefined,
): boolean {
  if (lastOn === undefined || lastOn?.equals(today)) return false;
  return standing(chore)?.on.equals(today) ?? false;
}

export type Seen = { dueOn: string; lastOn: string | null };

export function changedSince({ dueOn, last }: ChoreSchedule, seen: Seen): boolean {
  return dueOn?.toString() !== seen.dueOn || (last && last.on.toString()) !== seen.lastOn;
}

export type MarkDone = { kind: "unchanged" } | { kind: "done"; dueOn: Temporal.PlainDate | null };

export function markDone(chore: ChoreSchedule, today: Temporal.PlainDate): MarkDone {
  const { repeat, dueOn } = chore;
  if (!repeat) return isDone(chore) ? UNCHANGED : { kind: "done", dueOn };
  const last = standing(chore);
  if (last && !last.skipped && last.on.equals(today)) return UNCHANGED;
  if (repeat.kind === "fixed") {
    return { kind: "done", dueOn: nextFixedDay(repeat, later(dueOn, today)) };
  }
  return { kind: "done", dueOn: addRepeat(today, repeat) };
}

export type Skip =
  | { kind: "unchanged" }
  | { kind: "not-repeating" }
  | { kind: "moved"; dueOn: Temporal.PlainDate };

export function skip(chore: ChoreSchedule, today: Temporal.PlainDate): Skip {
  const { repeat, dueOn } = chore;
  if (!repeat || !dueOn) return { kind: "not-repeating" };
  const last = standing(chore);
  if (last?.skipped && last.on.equals(today)) return UNCHANGED;
  const from = later(dueOn, today);
  if (repeat.kind === "fixed") return { kind: "moved", dueOn: nextFixedDay(repeat, from) };
  return { kind: "moved", dueOn: addRepeat(from, repeat) };
}

export function canPutOff(chore: ChoreSchedule, today: Temporal.PlainDate): boolean {
  return !isDone(chore) && chore.dueOn !== null && before(chore.dueOn, today, true);
}

const UNCHANGED = { kind: "unchanged" } as const;

export const LAST_DAY = -1;

export const LAST_WEEK = -1;

export function nextFixedDay(rule: FixedRule, after: Temporal.PlainDate): Temporal.PlainDate {
  const from = after.add({ days: 1 });
  if (rule.unit === "month") {
    const month = from.with({ day: 1 });
    const past = monthsPast(rule, from);
    const day = dayInMonth(rule, past === 0 ? month : month.add({ months: rule.every - past }));
    return before(day, from) ? dayInMonth(rule, month.add({ months: rule.every })) : day;
  }
  const days = rule.days.filter((day) => day >= 1 && day <= 7).toSorted((a, b) => a - b);
  const [first] = days;
  if (first === undefined) throw new RangeError("This repeat rule falls on no day.");
  const monday = mondayOf(from);
  const past = weeksBetween(rule.anchor, from) % rule.every;
  if (past === 0) {
    const left = days.find((day) => day >= from.dayOfWeek);
    if (left !== undefined) return monday.add({ days: left - 1 });
  }
  const weeks = past < 0 ? -past : rule.every - past;
  return monday.add({ days: weeks * 7 + first - 1 });
}

export function isFixedDay(rule: FixedRule, day: Temporal.PlainDate): boolean {
  if (rule.unit === "month") {
    return monthsPast(rule, day) === 0 && day.equals(dayInMonth(rule, day.with({ day: 1 })));
  }
  if (!rule.days.includes(day.dayOfWeek)) return false;
  return weeksBetween(rule.anchor, day) % rule.every === 0;
}

function monthsPast(rule: MonthlyRule, day: Temporal.PlainDate): number {
  const months = (day.year - rule.anchor.year) * 12 + day.month - rule.anchor.month;
  return ((months % rule.every) + rule.every) % rule.every;
}

function dayInMonth(rule: MonthlyRule, first: Temporal.PlainDate): Temporal.PlainDate {
  const last = first.with({ day: first.daysInMonth });
  if ("days" in rule) {
    const [wanted] = rule.days;
    return wanted === LAST_DAY ? last : first.with({ day: wanted });
  }
  const { week, weekday } = rule;
  if (week === LAST_WEEK) return last.subtract({ days: (last.dayOfWeek - weekday + 7) % 7 });
  return first.add({ days: ((weekday - first.dayOfWeek + 7) % 7) + (week - 1) * 7 });
}

function weeksBetween(a: Temporal.PlainDate, b: Temporal.PlainDate): number {
  return mondayOf(a).until(mondayOf(b)).days / 7;
}

function mondayOf(day: Temporal.PlainDate): Temporal.PlainDate {
  return day.subtract({ days: day.dayOfWeek - 1 });
}

function later(a: Temporal.PlainDate | null, b: Temporal.PlainDate): Temporal.PlainDate {
  return a && before(b, a) ? a : b;
}

function addRepeat(date: Temporal.PlainDate, { every, unit }: RollingRule): Temporal.PlainDate {
  return date.add(unit === "week" ? { weeks: every } : { days: every });
}

export type Trip = {
  firstDay: Temporal.PlainDate;
  lastDay: Temporal.PlainDate;
  memberIds: readonly string[];
};

export type HeldChore = Pick<ChoreSchedule, "repeat" | "dueOn"> & { assigneeId: string | null };

export type Held = {
  dueOn: Temporal.PlainDate | null;
  held: boolean;
  heldFrom: Temporal.PlainDate | null;
};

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

export function heldAgain(
  shown: { dueOn: Temporal.PlainDate | null; heldFrom: Temporal.PlainDate | null },
  next: Temporal.PlainDate,
  today: Temporal.PlainDate,
): boolean {
  const { dueOn: home, heldFrom } = shown;
  if (!home || !heldFrom || !before(next, home)) return false;
  return !before(next, heldFrom) || !before(today, heldFrom);
}

type Days = { firstDay: Temporal.PlainDate; lastDay: Temporal.PlainDate };

function awayTogether(people: readonly string[], trips: readonly Trip[]): Days[] {
  return people
    .map((person) => joined(trips.filter(({ memberIds }) => memberIds.includes(person))))
    .reduce((together, theirs) => overlaps(together, theirs));
}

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

function comeBack(repeat: RepeatRule | null, lastDay: Temporal.PlainDate): Temporal.PlainDate {
  return repeat?.kind === "fixed" ? nextFixedDay(repeat, lastDay) : lastDay.add({ days: 1 });
}

function before(a: Temporal.PlainDate, b: Temporal.PlainDate, orSame = false): boolean {
  const order = Temporal.PlainDate.compare(a, b);
  return orSame ? order <= 0 : order < 0;
}
