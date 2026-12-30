import * as fc from "fast-check";
import { inject } from "vitest";

import {
  LAST_DAY,
  LAST_WEEK,
  type FixedRule,
  type RepeatRule,
  type RollingRule,
} from "../src/features/chores/chore-schedule.ts";

declare module "vitest" {
  export interface ProvidedContext {
    propertyRuns: number;
  }
}

export const propertyRuns = inject("propertyRuns");

fc.configureGlobal({ seed: 20_261_216, numRuns: propertyRuns });

export const START = Temporal.PlainDate.from("2026-01-01");
const dateIn = (days: number) =>
  fc.integer({ min: 0, max: days }).map((n) => START.add({ days: n }));
export const dates = dateIn(150);
export const anyDates = dateIn(4 * 366);

export const rollingRules: fc.Arbitrary<RollingRule> = fc.record({
  kind: fc.constantFrom("rolling" as const, undefined),
  every: fc.integer({ min: 1, max: 365 }),
  unit: fc.constantFrom("day" as const, "week" as const),
});

export const weeklyRules: fc.Arbitrary<Extract<FixedRule, { unit: "week" }>> = fc.record({
  kind: fc.constant("fixed" as const),
  unit: fc.constant("week" as const),
  every: fc.integer({ min: 1, max: 52 }),
  days: fc
    .uniqueArray(fc.integer({ min: 1, max: 7 }), { minLength: 1, maxLength: 7 })
    .map((days) => days.toSorted((a, b) => a - b)),
  anchor: anyDates,
});

const monthly = {
  kind: fc.constant("fixed" as const),
  unit: fc.constant("month" as const),
  every: fc.integer({ min: 1, max: 12 }),
  anchor: anyDates,
};

export const monthlyRules: fc.Arbitrary<Extract<FixedRule, { unit: "month"; days: unknown }>> =
  fc.record({
    ...monthly,
    days: fc.tuple(fc.oneof(fc.integer({ min: 1, max: 28 }), fc.constant(LAST_DAY))),
  });

export const monthlyWeekdayRules: fc.Arbitrary<Extract<FixedRule, { weekday: number }>> = fc.record(
  {
    ...monthly,
    week: fc.constantFrom(1 as const, 2 as const, 3 as const, 4 as const, LAST_WEEK),
    weekday: fc.integer({ min: 1, max: 7 }),
  },
);

export const fixedRules = fc.oneof(weeklyRules, monthlyRules, monthlyWeekdayRules);
export const rules: fc.Arbitrary<RepeatRule> = fc.oneof(rollingRules, fixedRules);

export const lastEntries = fc.option(fc.record({ on: dates, skipped: fc.boolean() }), {
  nil: null,
});
