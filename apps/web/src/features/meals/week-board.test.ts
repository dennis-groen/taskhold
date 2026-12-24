import { describe, expect, it } from "vitest";

import { shiftWeek, weekDays } from "./meal-week.ts";
import type { Meal, PlannedMeal } from "./meals.api.ts";
import { mealOn, weekBoard } from "./week-board.ts";

// Monday 14 to Sunday 20 December 2026, today Wednesday 16
const WEEK = "2026-12-14";
const TODAY = "2026-12-16";

const meal = (id: string, ingredients: string[] = []): Meal => ({
  id,
  name: id,
  ingredients,
  note: null,
  forgotten: false,
});
const on = (day: string, mealId: string): PlannedMeal => ({ id: day, mealId, day, cook: null });

const lasagne = meal("Lasagne", ["2 onions"]);
const soup = meal("Soup", ["Onion"]);
const leftovers = meal("Leftovers");
const meals = [lasagne, soup, leftovers];

const board = (
  week: string,
  plannedMeals: PlannedMeal[] = [],
  { today = TODAY, starterOn = null as string | null, mealList = meals } = {},
) => weekBoard(week, today, { meals: mealList, plannedMeals }, starterOn);

describe("the days of the week", () => {
  it("runs Monday to Sunday, each with its planned meal and the meal", () => {
    const planned = on("2026-12-15", "Soup");
    const { days } = board(WEEK, [planned]);
    expect(days.map((day) => day.day)).toEqual(weekDays(WEEK));
    expect(days[1]).toEqual({ day: "2026-12-15", planned, meal: soup });
    expect(days[0]).toEqual({ day: "2026-12-14", planned: undefined, meal: undefined });
  });

  it("folds this week's days gone by once there are two, and never drops a day", () => {
    const { earlier, shown } = board(WEEK);
    expect(earlier.map((day) => day.day)).toEqual(["2026-12-14", "2026-12-15"]);
    expect(shown.map((day) => day.day)).toEqual(weekDays(WEEK).slice(2));

    const sunday = board(WEEK, [], { today: "2026-12-20" });
    expect(sunday.shown.map((day) => day.day)).toEqual(["2026-12-20"]);
    expect([...sunday.earlier, ...sunday.shown].map((day) => day.day)).toEqual(weekDays(WEEK));
  });

  it("folds nothing for a single day gone by, or in another week", () => {
    for (const today of ["2026-12-14", "2026-12-15", "2026-12-21", "2026-12-13"]) {
      const { earlier, shown } = board(WEEK, [], { today });
      expect(earlier).toEqual([]);
      expect(shown.map((day) => day.day)).toEqual(weekDays(WEEK));
    }
  });

  it("counts the week's lunches planned, and those among the folded days", () => {
    const plannedMeals = [
      on("2026-12-14", "Soup"),
      on("2026-12-16", "Lasagne"),
      on("2026-12-18", "Soup"),
      on("2026-12-21", "Soup"),
    ];
    const { plannedCount, earlierPlanned } = board(WEEK, plannedMeals);
    expect(plannedCount).toBe(3);
    expect(earlierPlanned).toBe(1);
  });
});

describe("the arrows", () => {
  it("go back and ahead about a year, as far as the household's lunches are kept", () => {
    const today = "2026-12-03";
    const week = "2026-11-30";
    expect(board(shiftWeek(week, -51), [], { today }).canGoBack).toBe(true);
    expect(board(shiftWeek(week, -53), [], { today }).canGoBack).toBe(false);
    expect(board(shiftWeek(week, 51), [], { today }).canGoOn).toBe(true);
    expect(board(shiftWeek(week, 53), [], { today }).canGoOn).toBe(false);
  });
});

describe("what the week is called", () => {
  it("is this, next or last week near now, and lower-case in a sentence", () => {
    expect(board(WEEK)).toMatchObject({ label: "This week", name: "this week", farFromNow: false });
    expect(board("2026-12-21")).toMatchObject({ label: "Next week", name: "next week" });
    expect(board("2026-12-07")).toMatchObject({ label: "Last week", name: "last week" });
  });

  it("is its dates further off, which take you back to this week", () => {
    expect(board("2026-11-16")).toMatchObject({
      label: "16–22 Nov",
      name: "16–22 Nov",
      farFromNow: true,
    });
    expect(board("2026-11-30").label).toBe("30 Nov – 6 Dec");
    expect(board("2026-12-28").farFromNow).toBe(true);
  });
});

describe("shopping for the week", () => {
  // Monday 30 November to Sunday 6 December 2026, today Wednesday 2
  const week = "2026-11-30";
  const today = "2026-12-02";

  it("covers today on, and skips lunches with nothing to buy", () => {
    const plannedMeals = [
      on("2026-12-01", "Lasagne"),
      on("2026-12-02", "Soup"),
      on("2026-12-03", "Leftovers"),
      on("2026-12-04", "Lasagne"),
      on("2026-12-07", "Soup"),
    ];
    expect(board(week, plannedMeals, { today }).lunches).toEqual([
      { name: "Soup", ingredients: ["Onion"] },
      { name: "Lasagne", ingredients: ["2 onions"] },
    ]);
  });

  it("buys for a meal planned twice twice", () => {
    const plannedMeals = [on("2026-12-02", "Lasagne"), on("2026-12-04", "Lasagne")];
    expect(board(week, plannedMeals, { today }).lunches).toHaveLength(2);
  });

  it("says why there's no shop: gone by, needs a list, or needs ingredients", () => {
    expect(board(week, [], { today: "2026-12-07" }).noShop).toMatch(/gone by/);
    expect(board(week, [on("2026-12-06", "Soup")], { today: "2026-12-06" }).noShop).toMatch(
      /^Make a shopping list/,
    );
    expect(board(week, [on("2026-12-06", "Leftovers")], { today: "2026-12-06" }).noShop).toMatch(
      /^Plan lunches/,
    );
  });
});

describe("the week starter", () => {
  // Cooked before, so Cook again has something to offer
  const cooked = on("2026-11-02", "Soup");
  const open = weekDays(WEEK).filter((day) => day >= TODAY);

  it("offers the open days from today on and the meals cooked before", () => {
    const { offer } = board(WEEK, [cooked, on("2026-12-17", "Lasagne")]);
    expect(offer).toEqual({
      days: ["2026-12-16", "2026-12-18", "2026-12-19", "2026-12-20"],
      chips: [soup],
    });
  });

  it("offers nothing for a full week, or before anything was cooked", () => {
    expect(board(WEEK, [cooked, ...open.map((day) => on(day, "Soup"))]).offer).toBeNull();
    expect(board(WEEK).offer).toBeNull();
  });

  it("opens on an empty week, stays while it fills, and closes for good when it's full", () => {
    // Two meals cooked before, so a chip is left once one is planned this week
    let planned = [cooked, on("2026-11-03", "Lasagne")];
    const opened = board(WEEK, planned);
    expect(opened.starterOn).toBe(WEEK);

    planned = [...planned, on(TODAY, "Soup")];
    const filling = board(WEEK, planned, { starterOn: opened.starterOn });
    expect(filling.starterOn).toBe(WEEK);

    planned = [...planned, ...open.slice(1).map((day) => on(day, "Soup"))];
    const full = board(WEEK, planned, { starterOn: filling.starterOn });
    expect(full.starterOn).toBeNull();

    // A day cleared again doesn't open it in that week
    planned = planned.filter((plan) => plan.day !== open.at(-1));
    expect(board(WEEK, planned, { starterOn: full.starterOn }).starterOn).toBeNull();
  });

  it("starts afresh on another empty week, and stays shut on one already planned", () => {
    const next = "2026-12-21";
    expect(board(next, [cooked], { starterOn: WEEK }).starterOn).toBe(next);
    expect(board(next, [cooked, on("2026-12-22", "Soup")], { starterOn: WEEK }).starterOn).toBe(
      null,
    );
  });

  it("stays shut on a week gone by, with nothing to fill", () => {
    expect(board("2026-12-07", [cooked]).starterOn).toBeNull();
  });
});

describe("the meal on a day", () => {
  it("is found in any week, for moving a meal", () => {
    const data = { meals, plannedMeals: [on("2026-12-22", "Lasagne")] };
    expect(mealOn("2026-12-22", data)).toBe(lasagne);
    expect(mealOn("2026-12-23", data)).toBeUndefined();
  });
});
