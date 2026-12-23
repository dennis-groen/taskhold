import { describe, expect, it } from "vitest";

import { weekDays } from "./meal-week.ts";
import type { Meal } from "./meals.api.ts";
import { lunchesToShopFor, mealsAskingFor, noShopText } from "./week-shop.ts";

const meal = (id: string, ingredients: string[]): Meal => ({
  id,
  name: id,
  ingredients,
  note: null,
  forgotten: false,
});
const meals = [meal("Lasagne", ["2 onions"]), meal("Soup", ["Onion"]), meal("Leftovers", [])];
const on = (day: string, mealId: string) => ({ id: day, mealId, day, cook: null });
// Monday 30 November to Sunday 6 December 2026
const days = weekDays("2026-11-30");

describe("shopping for a week's lunches", () => {
  it("covers today and the days after, and skips lunches with nothing to buy", () => {
    const plannedMeals = [
      on("2026-12-01", "Lasagne"),
      on("2026-12-02", "Soup"),
      on("2026-12-03", "Leftovers"),
      on("2026-12-04", "Lasagne"),
      on("2026-12-07", "Soup"),
    ];
    const names = lunchesToShopFor(days, "2026-12-02", { meals, plannedMeals }).map((m) => m.name);
    expect(names).toEqual(["Soup", "Lasagne"]);
  });

  it("buys for a meal planned twice twice, and names it once", () => {
    const plannedMeals = [on("2026-12-02", "Lasagne"), on("2026-12-04", "Lasagne")];
    const lunches = lunchesToShopFor(days, "2026-12-02", { meals, plannedMeals });
    expect(lunches).toHaveLength(2);
    expect(mealsAskingFor(["2 onions"], lunches)).toBe("Lasagne");
  });
});

describe("a week with no shop to offer", () => {
  it("says it has gone by, needs a list, or needs ingredients", () => {
    expect(noShopText(days, "2026-12-07", 0)).toMatch(/gone by/);
    expect(noShopText(days, "2026-12-06", 2)).toMatch(/^Make a shopping list/);
    expect(noShopText(days, "2026-12-06", 0)).toMatch(/^Plan lunches/);
  });
});
