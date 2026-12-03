import { describe, expect, it } from "vitest";

import { cookAgain } from "./cook-again.ts";
import type { Meal, PlannedMeal } from "./meals.api.ts";

const meal = (id: string, name: string, forgotten = false): Meal => ({
  id,
  name,
  ingredients: [],
  note: null,
  forgotten,
});
const on = (mealId: string, day: string): PlannedMeal => ({
  id: `${mealId}-${day}`,
  mealId,
  day,
  cook: null,
});

const meals = [
  meal("lasagne", "Lasagne"),
  meal("curry", "Green curry"),
  meal("soup", "Pumpkin soup"),
  meal("tacos", "Tacos"),
  meal("stew", "Crème stew", true),
];
// Thursday 3 December 2026, in the week from Monday 30 November
const today = "2026-12-03";
const week = "2026-11-30";

describe("Cook again with nothing typed", () => {
  it("offers what's been cooked, the most often cooked first", () => {
    const planned = [
      on("soup", "2026-10-01"),
      on("curry", "2026-10-02"),
      on("curry", "2026-10-09"),
      on("curry", "2026-10-16"),
      on("lasagne", "2026-10-03"),
      on("lasagne", "2026-10-10"),
    ];
    expect(cookAgain({ meals, planned, today, week }).map((m) => m.id)).toEqual([
      "curry",
      "lasagne",
      "soup",
    ]);
  });

  it("lets meals cooked in the last 14 days, or planned this week, rest", () => {
    const planned = [
      on("soup", "2026-10-01"),
      on("curry", "2026-11-20"),
      on("lasagne", "2026-10-03"),
      on("lasagne", "2026-12-04"),
    ];
    expect(cookAgain({ meals, planned, today, week }).map((m) => m.id)).toEqual(["soup"]);
  });

  it("doesn't count a day that hasn't passed as cooked", () => {
    const planned = [on("tacos", "2026-12-20")];
    expect(cookAgain({ meals, planned, today, week })).toEqual([]);
  });

  it("leaves forgotten meals out", () => {
    const planned = [on("stew", "2026-10-01")];
    expect(cookAgain({ meals, planned, today, week })).toEqual([]);
  });
});

describe("Cook again while typing", () => {
  const planned = [on("soup", "2026-10-01"), on("curry", "2026-11-30"), on("stew", "2026-10-01")];

  it("offers cooked meals with a word starting with what's typed, resting or not", () => {
    expect(cookAgain({ meals, planned, today, week, typed: "cu" }).map((m) => m.id)).toEqual([
      "curry",
    ]);
    expect(cookAgain({ meals, planned, today, week, typed: "PUMP" }).map((m) => m.id)).toEqual([
      "soup",
    ]);
  });

  it("matches the start of words only, and still leaves forgotten meals out", () => {
    expect(cookAgain({ meals, planned, today, week, typed: "urry" })).toEqual([]);
    expect(cookAgain({ meals, planned, today, week, typed: "creme" })).toEqual([]);
  });
});
