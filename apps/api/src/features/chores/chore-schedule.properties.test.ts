// The schedule rules as properties: each holds for every chore, rule, history and set of trips
// fast-check makes up, not only the examples in chore-schedule.test.ts. The seed is fixed so a
// failure is the same on every machine; it prints the smallest case it shrank to. Run more cases
// with FC_RUNS=100000 pnpm test chore-schedule (vitest.config.ts passes it on).
import * as fc from "fast-check";
import { describe, expect, inject, it } from "vitest";

import {
  LAST_DAY,
  canPutOff,
  heldAgain,
  heldDueOn,
  isDone,
  isFixedDay,
  markDone,
  nextFixedDay,
  skip,
  type ChoreSchedule,
  type FixedRule,
  type RepeatRule,
  type RollingRule,
  type Trip,
} from "./chore-schedule.ts";
import type { RepeatInput } from "./chores.schema.ts";
import { repeatOf, repeatValues, scheduleOf } from "./shown-chores.ts";

declare module "vitest" {
  export interface ProvidedContext {
    /** How many cases each property tries: FC_RUNS, or 1,000 */
    propertyRuns: number;
  }
}

fc.configureGlobal({ seed: 20_261_216, numRuns: inject("propertyRuns") });

// Dates in a few months around one point, so due dates, today and trips overlap often
const START = Temporal.PlainDate.from("2026-01-01");
const dateIn = (days: number) =>
  fc.integer({ min: 0, max: days }).map((n) => START.add({ days: n }));
const dates = dateIn(150);
// Further apart for the repeat rules on their own: leap years, month ends, a year's weeks
const anyDates = dateIn(4 * 366);

const rollingRules: fc.Arbitrary<RollingRule> = fc.record({
  // Rules saved before fixed repeats have no kind
  kind: fc.constantFrom("rolling" as const, undefined),
  every: fc.integer({ min: 1, max: 365 }),
  unit: fc.constantFrom("day" as const, "week" as const),
});

const weeklyRules: fc.Arbitrary<FixedRule> = fc.record({
  kind: fc.constant("fixed" as const),
  unit: fc.constant("week" as const),
  every: fc.integer({ min: 1, max: 52 }),
  days: fc
    .uniqueArray(fc.integer({ min: 1, max: 7 }), { minLength: 1, maxLength: 7 })
    .map((days) => days.toSorted((a, b) => a - b)),
  anchor: anyDates,
});

const monthlyRules: fc.Arbitrary<FixedRule> = fc.record({
  kind: fc.constant("fixed" as const),
  unit: fc.constant("month" as const),
  every: fc.constant(1 as const),
  days: fc.tuple(fc.oneof(fc.integer({ min: 1, max: 28 }), fc.constant(LAST_DAY))),
  anchor: anyDates,
});

const fixedRules = fc.oneof(weeklyRules, monthlyRules);
const rules: fc.Arbitrary<RepeatRule> = fc.oneof(rollingRules, fixedRules);

const lastEntries = fc.option(fc.record({ on: dates, skipped: fc.boolean() }), { nil: null });

/** A repeating chore: it always has a due date */
const repeatingChores: fc.Arbitrary<
  ChoreSchedule & { repeat: RepeatRule; dueOn: Temporal.PlainDate }
> = fc.record({ repeat: rules, dueOn: dates, last: lastEntries });

const oneOffChores: fc.Arbitrary<ChoreSchedule> = fc.record({
  repeat: fc.constant(null),
  dueOn: fc.option(dates, { nil: null }),
  last: lastEntries,
});

const chores = fc.oneof(repeatingChores, oneOffChores);

const before = (a: Temporal.PlainDate, b: Temporal.PlainDate) =>
  Temporal.PlainDate.compare(a, b) < 0;
const later = (a: Temporal.PlainDate, b: Temporal.PlainDate) => (before(a, b) ? b : a);

/** Every fixed day of the rule strictly between `from` and `to`, found one day at a time */
function fixedDaysBetween(fixedRule: FixedRule, from: Temporal.PlainDate, to: Temporal.PlainDate) {
  const found: Temporal.PlainDate[] = [];
  for (let day = from.add({ days: 1 }); before(day, to); day = day.add({ days: 1 })) {
    if (isFixedDay(fixedRule, day)) found.push(day);
  }
  return found;
}

describe("marking a chore done", () => {
  it("moves a repeating chore to a day after today", () => {
    fc.assert(
      fc.property(repeatingChores, dates, (chore, today) => {
        const result = markDone(chore, today);
        if (result.kind === "done") expect(result.dueOn && before(today, result.dueOn)).toBe(true);
      }),
    );
  });

  it("counts a rolling chore's next due date from today, not from when it was due", () => {
    fc.assert(
      fc.property(rollingRules, dates, dates, (repeat, dueOn, today) => {
        const { every, unit } = repeat;
        expect(markDone({ repeat, dueOn, last: null }, today)).toEqual({
          kind: "done",
          dueOn: today.add(unit === "week" ? { weeks: every } : { days: every }),
        });
      }),
    );
  });

  it("moves a fixed chore to its first fixed day after it was due, or after today when late", () => {
    fc.assert(
      fc.property(fixedRules, dates, dates, (repeat, dueOn, today) => {
        const result = markDone({ repeat, dueOn, last: null }, today);
        if (result.kind !== "done" || !result.dueOn) throw new Error("expected a due date");
        expect(isFixedDay(repeat, result.dueOn)).toBe(true);
        expect(fixedDaysBetween(repeat, later(dueOn, today), result.dueOn)).toEqual([]);
      }),
    );
  });

  it("changes nothing the second time the same day, so a double tap counts once", () => {
    fc.assert(
      fc.property(chores, dates, (chore, today) => {
        const first = markDone(chore, today);
        if (first.kind !== "done") return;
        const after = { ...chore, dueOn: first.dueOn, last: { on: today, skipped: false } };
        expect(markDone(after, today)).toEqual({ kind: "unchanged" });
      }),
    );
  });

  it("still counts after a skip earlier the same day", () => {
    fc.assert(
      fc.property(repeatingChores, dates, (chore, today) => {
        const skipped = { ...chore, last: { on: today, skipped: true } };
        expect(markDone(skipped, today).kind).toBe("done");
      }),
    );
  });

  it("leaves a one-off chore's due date as it was", () => {
    fc.assert(
      fc.property(oneOffChores, dates, (chore, today) => {
        const result = markDone(chore, today);
        expect(result).toEqual(
          isDone(chore) ? { kind: "unchanged" } : { kind: "done", dueOn: chore.dueOn },
        );
      }),
    );
  });

  it("calls only a one-off chore whose last entry isn't a skip done", () => {
    fc.assert(
      fc.property(chores, (chore) => {
        expect(isDone(chore)).toBe(
          chore.repeat === null && chore.last !== null && !chore.last.skipped,
        );
      }),
    );
  });
});

describe("skipping a chore", () => {
  it("only skips repeating chores", () => {
    fc.assert(
      fc.property(oneOffChores, dates, (chore, today) => {
        expect(skip(chore, today)).toEqual({ kind: "not-repeating" });
      }),
    );
  });

  it("moves it past both its due date and today, so it's never overdue straight after", () => {
    fc.assert(
      fc.property(repeatingChores, dates, (chore, today) => {
        const result = skip(chore, today);
        if (result.kind !== "moved") return;
        expect(before(chore.dueOn, result.dueOn)).toBe(true);
        expect(before(today, result.dueOn)).toBe(true);
      }),
    );
  });

  it("moves a rolling chore one repeat on from its due date, or from today when overdue", () => {
    fc.assert(
      fc.property(rollingRules, dates, dates, (repeat, dueOn, today) => {
        const { every, unit } = repeat;
        expect(skip({ repeat, dueOn, last: null }, today)).toEqual({
          kind: "moved",
          dueOn: later(dueOn, today).add(unit === "week" ? { weeks: every } : { days: every }),
        });
      }),
    );
  });

  it("moves a fixed chore to its next fixed day", () => {
    fc.assert(
      fc.property(fixedRules, dates, dates, (repeat, dueOn, today) => {
        const result = skip({ repeat, dueOn, last: null }, today);
        if (result.kind !== "moved") throw new Error("expected it to move");
        expect(isFixedDay(repeat, result.dueOn)).toBe(true);
        expect(fixedDaysBetween(repeat, later(dueOn, today), result.dueOn)).toEqual([]);
      }),
    );
  });

  it("changes nothing the second time the same day", () => {
    fc.assert(
      fc.property(repeatingChores, dates, (chore, today) => {
        const first = skip(chore, today);
        if (first.kind !== "moved") return;
        const after = { ...chore, dueOn: first.dueOn, last: { on: today, skipped: true } };
        expect(skip(after, today)).toEqual({ kind: "unchanged" });
      }),
    );
  });
});

describe("putting a chore off", () => {
  it("is offered for a chore that isn't done and is due today or overdue", () => {
    fc.assert(
      fc.property(chores, dates, (chore, today) => {
        const due = chore.dueOn !== null && !before(today, chore.dueOn);
        expect(canPutOff(chore, today)).toBe(!isDone(chore) && due);
      }),
    );
  });

  it("isn't offered again the same day once it's put off to tomorrow", () => {
    fc.assert(
      fc.property(chores, dates, (chore, today) => {
        expect(canPutOff({ ...chore, dueOn: today.add({ days: 1 }) }, today)).toBe(false);
      }),
    );
  });
});

describe("fixed days", () => {
  it("finds the first fixed day after a date", () => {
    fc.assert(
      fc.property(fixedRules, anyDates, (rule, after) => {
        const next = nextFixedDay(rule, after);
        expect(before(after, next)).toBe(true);
        expect(isFixedDay(rule, next)).toBe(true);
        expect(fixedDaysBetween(rule, after, next)).toEqual([]);
      }),
    );
  });

  it("falls only on the rule's weekdays", () => {
    fc.assert(
      fc.property(weeklyRules, anyDates, (rule, day) => {
        if (isFixedDay(rule, day)) expect(rule.days).toContain(day.dayOfWeek);
      }),
    );
  });

  it("repeats a weekly rule every `every` weeks", () => {
    fc.assert(
      fc.property(weeklyRules, anyDates, (rule, day) => {
        expect(isFixedDay(rule, day.add({ weeks: rule.every }))).toBe(isFixedDay(rule, day));
      }),
    );
  });

  it("skips the weeks in between when it repeats every few weeks", () => {
    fc.assert(
      fc.property(weeklyRules, anyDates, fc.integer({ min: 1, max: 51 }), (rule, day, weeks) => {
        fc.pre(weeks % rule.every !== 0);
        if (isFixedDay(rule, day)) expect(isFixedDay(rule, day.add({ weeks }))).toBe(false);
      }),
    );
  });

  it("counts the weeks from the anchor's week, so every listed weekday of that week is a fixed day", () => {
    fc.assert(
      fc.property(weeklyRules, (rule) => {
        const monday = rule.anchor.subtract({ days: rule.anchor.dayOfWeek - 1 });
        for (const weekday of rule.days) {
          expect(isFixedDay(rule, monday.add({ days: weekday - 1 }))).toBe(true);
        }
      }),
    );
  });

  it("falls on a monthly rule's day of the month, or the month's last day", () => {
    fc.assert(
      fc.property(monthlyRules, anyDates, (rule, after) => {
        const next = nextFixedDay(rule, after);
        const [wanted] = rule.days;
        expect(next.day).toBe(wanted === LAST_DAY ? next.daysInMonth : wanted);
        // In the same month or the one after
        const month = next.toPlainYearMonth();
        const thisMonth = after.toPlainYearMonth();
        expect(month.equals(thisMonth) || month.equals(thisMonth.add({ months: 1 }))).toBe(true);
      }),
    );
  });

  it("says so when a rule falls on no day at all, instead of searching forever", () => {
    const none: FixedRule = { kind: "fixed", unit: "week", every: 1, days: [], anchor: START };
    expect(() => nextFixedDay(none, START)).toThrow(
      new RangeError("This repeat rule falls on no day."),
    );
  });
});

const MEMBERS: readonly string[] = ["ana", "ben", "cai"];

const trips: fc.Arbitrary<Trip> = fc
  .record({
    firstDay: dates,
    length: fc.integer({ min: 0, max: 21 }),
    memberIds: fc.subarray([...MEMBERS], { minLength: 1 }),
  })
  .map(({ firstDay, length, memberIds }) => ({
    firstDay,
    lastDay: firstDay.add({ days: length }),
    memberIds,
  }));

const households = fc.record({
  trips: fc.array(trips, { maxLength: 4 }),
  memberIds: fc.subarray([...MEMBERS], { minLength: 1 }),
  today: dates,
});

const heldChores = fc.record({
  repeat: fc.option(rules, { nil: null }),
  dueOn: fc.option(dates, { nil: null }),
  // Someone who left ("dee") counts as nobody
  assigneeId: fc.constantFrom(null, ...MEMBERS, "dee"),
});

/** Who a chore waits for, as heldDueOn reads it */
function peopleFor(assigneeId: string | null, memberIds: readonly string[]) {
  return assigneeId && memberIds.includes(assigneeId) ? [assigneeId] : memberIds;
}

function allAway(people: readonly string[], away: readonly Trip[], day: Temporal.PlainDate) {
  const isAway = (person: string) =>
    away.some(
      ({ memberIds, firstDay, lastDay }) =>
        memberIds.includes(person) && !before(day, firstDay) && !before(lastDay, day),
    );
  return people.length > 0 && people.every(isAway);
}

describe("holding chores while people are away", () => {
  it("holds nothing when nobody is away", () => {
    fc.assert(
      fc.property(heldChores, households, (chore, { memberIds, today }) => {
        expect(heldDueOn(chore, { trips: [], memberIds, today })).toEqual({
          dueOn: chore.dueOn,
          held: false,
          heldFrom: null,
        });
      }),
    );
  });

  it("never brings a chore due on a day when everyone it waits for is away", () => {
    fc.assert(
      fc.property(heldChores, households, (chore, home) => {
        const { dueOn } = heldDueOn(chore, home);
        if (!dueOn) return;
        expect(allAway(peopleFor(chore.assigneeId, home.memberIds), home.trips, dueOn)).toBe(false);
      }),
    );
  });

  it("only ever moves a due date later", () => {
    fc.assert(
      fc.property(heldChores, households, (chore, home) => {
        const { dueOn } = heldDueOn(chore, home);
        if (!chore.dueOn || !dueOn) expect(dueOn).toBe(chore.dueOn);
        else expect(before(dueOn, chore.dueOn)).toBe(false);
      }),
    );
  });

  it("brings a held fixed chore back on one of its fixed days", () => {
    fc.assert(
      fc.property(heldChores, households, (chore, home) => {
        const { dueOn } = heldDueOn(chore, home);
        if (chore.repeat?.kind === "fixed" && dueOn && chore.dueOn && !dueOn.equals(chore.dueOn)) {
          expect(isFixedDay(chore.repeat, dueOn)).toBe(true);
        }
      }),
    );
  });

  it("brings a held chore that isn't fixed back on the first day someone it waits for is home", () => {
    fc.assert(
      fc.property(heldChores, households, (chore, home) => {
        const { dueOn } = heldDueOn(chore, home);
        if (chore.repeat?.kind === "fixed" || !dueOn || !chore.dueOn || dueOn.equals(chore.dueOn)) {
          return;
        }
        const people = peopleFor(chore.assigneeId, home.memberIds);
        expect(allAway(people, home.trips, dueOn.subtract({ days: 1 }))).toBe(true);
      }),
    );
  });

  it("says it's held, and since when, only while the time away that holds it hasn't ended", () => {
    fc.assert(
      fc.property(heldChores, households, (chore, home) => {
        const { dueOn, held, heldFrom } = heldDueOn(chore, home);
        expect(heldFrom !== null).toBe(held);
        if (!held || !dueOn || !heldFrom) return;
        expect(before(home.today, dueOn)).toBe(true);
        expect(before(heldFrom, dueOn)).toBe(true);
      }),
    );
  });

  it("doesn't depend on the order the trips come in", () => {
    fc.assert(
      fc.property(heldChores, households, (chore, home) => {
        const reversed = { ...home, trips: home.trips.toReversed() };
        expect(heldDueOn(chore, reversed)).toEqual(heldDueOn(chore, home));
      }),
    );
  });

  it("waits only for the assignee: other people's trips don't hold an assigned chore", () => {
    fc.assert(
      fc.property(heldChores, households, (chore, home) => {
        const { assigneeId } = chore;
        fc.pre(assigneeId !== null && home.memberIds.includes(assigneeId));
        const theirs = home.trips.filter(
          ({ memberIds }) => assigneeId && memberIds.includes(assigneeId),
        );
        expect(heldDueOn(chore, { ...home, trips: theirs })).toEqual(heldDueOn(chore, home));
      }),
    );
  });

  it("waits for everyone when the assignee has left the household", () => {
    fc.assert(
      fc.property(heldChores, households, (chore, home) => {
        expect(heldDueOn({ ...chore, assigneeId: "dee" }, home)).toEqual(
          heldDueOn({ ...chore, assigneeId: null }, home),
        );
      }),
    );
  });

  it("holds a next due date again only while it's before the day home the chore shows", () => {
    fc.assert(
      fc.property(heldChores, households, dates, (chore, home, next) => {
        const shown = heldDueOn(chore, home);
        const again = heldAgain(shown, next, home.today);
        const { held, dueOn: dayHome, heldFrom } = shown;
        if (!held || !dayHome || !heldFrom || !before(next, dayHome)) expect(again).toBe(false);
        else expect(again).toBe(!before(next, heldFrom) || !before(home.today, heldFrom));
      }),
    );
  });
});

/** A fixed rule as an app sends it: without its anchor, which is the due date it's set with */
function withoutAnchor(rule: FixedRule): RepeatInput {
  const [day = LAST_DAY] = rule.days;
  return rule.unit === "month"
    ? { kind: "fixed", unit: "month", every: 1, days: [day] }
    : { kind: "fixed", unit: "week", every: rule.every, days: [...rule.days] };
}

describe("storing a repeat rule", () => {
  it("reads back the rule it stored, a fixed one anchored on the due date it was set with", () => {
    fc.assert(
      fc.property(rules, dates, (repeat, dueOn) => {
        // A fixed rule is sent without its anchor
        const input = repeat.kind === "fixed" ? withoutAnchor(repeat) : repeat;
        const stored = repeatOf(repeatValues(input, dueOn));
        expect(stored).toEqual(
          repeat.kind === "fixed"
            ? { ...repeat, days: [...repeat.days], anchor: dueOn }
            : { kind: "rolling", every: repeat.every, unit: repeat.unit },
        );
      }),
    );
  });

  it("stores no rule for a one-off chore", () => {
    fc.assert(
      fc.property(fc.option(dates, { nil: null }), (dueOn) => {
        expect(repeatOf(repeatValues(null, dueOn))).toBeNull();
      }),
    );
  });

  it("stores only rows the chore table's check constraints allow", () => {
    fc.assert(
      fc.property(fc.option(rules, { nil: null }), dates, (repeat, dueOn) => {
        const input = repeat?.kind === "fixed" ? withoutAnchor(repeat) : repeat;
        const row = repeatValues(input, dueOn);
        expect(["rolling", "fixed"]).toContain(row.repeatKind);
        // chore_repeat_check: both or neither of every and unit
        expect(row.repeatEvery === null).toBe(row.repeatUnit === null);
        // chore_repeat_kind_check
        if (row.repeatKind === "fixed") {
          expect(row.repeatAnchor).not.toBeNull();
          expect(row.repeatDays?.length).toBeGreaterThan(0);
        } else {
          expect(row.repeatDays).toBeNull();
          expect(row.repeatAnchor).toBeNull();
          expect(row.repeatUnit).not.toBe("month");
        }
      }),
    );
  });

  it("reads any row, even one the constraints forbid, as no rule or a whole one (a fixed rule missing its parts as rolling)", () => {
    const columns = fc.record({
      repeatEvery: fc.option(fc.integer({ min: 1, max: 52 }), { nil: null }),
      repeatUnit: fc.constantFrom(null, "day" as const, "week" as const, "month" as const),
      repeatKind: fc.constantFrom("rolling" as const, "fixed" as const),
      // Never empty: chore_repeat_kind_check holds a fixed rule's days to 1–7, and an empty list
      // would read as a weekly rule that falls on no day
      repeatDays: fc.option(
        fc.array(fc.integer({ min: -1, max: 28 }), { minLength: 1, maxLength: 3 }),
        {
          nil: null,
        },
      ),
      repeatAnchor: fc.option(dates, { nil: null }),
    });
    fc.assert(
      fc.property(columns, (row) => {
        const repeat = repeatOf(row);
        if (repeat === null) return;
        expect(row.repeatEvery).not.toBeNull();
        expect(repeat.every).toBe(row.repeatUnit === "month" ? 1 : row.repeatEvery);
        if (repeat.kind === "fixed") {
          expect(row.repeatKind).toBe("fixed");
          expect(repeat.anchor).toEqual(row.repeatAnchor);
          expect(repeat.days.length).toBeGreaterThan(0);
        } else {
          expect(["day", "week"]).toContain(repeat.unit);
        }
      }),
    );
  });

  it("schedules a chore from its row and the newest entry in its history", () => {
    fc.assert(
      fc.property(fc.option(rules, { nil: null }), dates, lastEntries, (repeat, dueOn, entry) => {
        const input = repeat?.kind === "fixed" ? withoutAnchor(repeat) : repeat;
        const row = { ...repeatValues(input, dueOn), dueOn };
        const latest = entry && { completedOn: entry.on, skipped: entry.skipped };
        expect(scheduleOf(row, latest)).toEqual({ repeat: repeatOf(row), dueOn, last: entry });
      }),
    );
  });
});
