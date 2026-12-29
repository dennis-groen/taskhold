// How a repeat rule is stored and told to older apps, as properties that hold for every rule
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { dates, lastEntries, rules } from "../../../test/schedule-arbitraries.ts";
import { LAST_WEEK, type FixedRule } from "./chore-schedule.ts";
import type { RepeatInput } from "./chores.schema.ts";
import { anchorOf, olderRepeat, repeatOf, repeatValues } from "./repeat-columns.ts";
import { scheduleOf } from "./shown-chores.ts";

/** A fixed rule as an app sends it: without its anchor, which is the due date it's set with */
function withoutAnchor(rule: FixedRule): RepeatInput {
  const { every } = rule;
  if (rule.unit === "week") return { kind: "fixed", unit: "week", every, days: [...rule.days] };
  return "days" in rule
    ? { kind: "fixed", unit: "month", every, days: [...rule.days] }
    : { kind: "fixed", unit: "month", every, week: rule.week, weekday: rule.weekday };
}

describe("storing a repeat rule", () => {
  it("reads back the rule it stored, a fixed one anchored on the due date it was set with", async () => {
    await fc.assert(
      fc.property(rules, dates, (repeat, dueOn) => {
        // A fixed rule is sent without its anchor
        const input = repeat.kind === "fixed" ? withoutAnchor(repeat) : repeat;
        const stored = repeatOf(repeatValues(input, dueOn));
        expect(stored).toEqual(
          repeat.kind === "fixed"
            ? { ...repeat, anchor: dueOn }
            : { kind: "rolling", every: repeat.every, unit: repeat.unit },
        );
      }),
    );
  });

  it("tells an older app only rules it knows, about as often as the real one", async () => {
    await fc.assert(
      fc.property(rules, dates, (repeat, anchor) => {
        const rule = repeatOf(
          repeatValues(repeat.kind === "fixed" ? withoutAnchor(repeat) : repeat, anchor),
        );
        const told = olderRepeat(rule);
        const known =
          rule?.kind !== "fixed" || rule.unit === "week" || ("days" in rule && rule.every === 1);
        if (known) {
          expect(told).toEqual(rule);
          return;
        }
        // No day it could get wrong, and within half a week of the months it stands for
        expect(told).toMatchObject({ kind: "rolling", unit: "week" });
        expect(Math.abs((told?.every ?? 0) * 7 - rule.every * (364 / 12))).toBeLessThanOrEqual(3.5);
      }),
    );
  });

  it("keeps the anchor of a rule that has one", async () => {
    await fc.assert(
      fc.property(fc.option(rules, { nil: null }), (repeat) => {
        const anchor = repeat?.kind === "fixed" ? repeat.anchor : null;
        expect(anchorOf(repeat)).toEqual(anchor);
        expect(repeatValues(repeat, anchorOf(repeat)).repeatAnchor).toEqual(anchor);
      }),
    );
  });

  it("stores no rule for a one-off chore", async () => {
    await fc.assert(
      fc.property(fc.option(dates, { nil: null }), (dueOn) => {
        expect(repeatOf(repeatValues(null, dueOn))).toBeNull();
      }),
    );
  });

  it("stores only rows the chore table's check constraints allow", async () => {
    await fc.assert(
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
        // chore_repeat_week_check
        if (row.repeatWeek !== null) {
          expect(row.repeatUnit).toBe("month");
          expect(row.repeatDays).toHaveLength(1);
        }
      }),
    );
  });

  it("reads any row, even one the constraints forbid, as no rule or a whole one (a fixed rule missing its parts as rolling)", async () => {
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
      repeatWeek: fc.option(fc.integer({ min: -2, max: 6 }), { nil: null }),
      repeatAnchor: fc.option(dates, { nil: null }),
    });
    await fc.assert(
      fc.property(columns, (row) => {
        const repeat = repeatOf(row);
        if (repeat === null) return;
        expect(row.repeatEvery).not.toBeNull();
        expect(repeat.every).toBe(row.repeatEvery);
        if (repeat.kind === "fixed") {
          expect(row.repeatKind).toBe("fixed");
          expect(repeat.anchor).toEqual(row.repeatAnchor);
          if ("days" in repeat) expect(repeat.days.length).toBeGreaterThan(0);
          // A monthly weekday only from a week a rule can have
          else expect([1, 2, 3, 4, LAST_WEEK]).toContain(row.repeatWeek);
        } else {
          expect(["day", "week"]).toContain(repeat.unit);
        }
      }),
    );
  });

  it("schedules a chore from its row and the newest entry in its history", async () => {
    await fc.assert(
      fc.property(fc.option(rules, { nil: null }), dates, lastEntries, (repeat, dueOn, entry) => {
        const input = repeat?.kind === "fixed" ? withoutAnchor(repeat) : repeat;
        const row = { ...repeatValues(input, dueOn), dueOn };
        const latest = entry && { completedOn: entry.on, skipped: entry.skipped };
        expect(scheduleOf(row, latest)).toEqual({ repeat: repeatOf(row), dueOn, last: entry });
      }),
    );
  });
});
