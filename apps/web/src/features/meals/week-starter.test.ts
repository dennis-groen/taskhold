import { describe, expect, it } from "vitest";

import type { Meal } from "./meals.api.ts";
import { openDays, starterOffer, starterWeek } from "./week-starter.ts";

// Monday 14 to Sunday 20 December 2026, today Wednesday 16
const WEEK = "2026-12-14";
const TODAY = "2026-12-16";

describe("openDays", () => {
  it("lists the days from today on with nothing planned", () => {
    expect(openDays(WEEK, TODAY, ["2026-12-17"])).toEqual([
      "2026-12-16",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
  });

  it("has every day of a week to come", () => {
    expect(openDays("2026-12-21", TODAY, [])).toHaveLength(7);
  });

  it("has none in a week gone by", () => {
    expect(openDays("2026-12-07", TODAY, [])).toEqual([]);
  });
});

describe("starterWeek", () => {
  const open = openDays(WEEK, TODAY, []);

  it("opens on a week with nothing planned and days left", () => {
    expect(starterWeek(null, WEEK, 0, open)).toBe(WEEK);
  });

  it("stays shut on a week that already has a lunch planned", () => {
    expect(starterWeek(null, WEEK, 1, open.slice(1))).toBeNull();
  });

  it("stays shut on a week gone by, with nothing to fill", () => {
    expect(starterWeek(null, "2026-12-07", 0, [])).toBeNull();
  });

  it("stays open while the week fills", () => {
    const opened = starterWeek(null, WEEK, 0, open);
    expect(starterWeek(opened, WEEK, 2, open.slice(2))).toBe(WEEK);
  });

  it("closes once no day is left, and doesn't open again in that week", () => {
    const opened = starterWeek(null, WEEK, 0, open);
    const full = starterWeek(opened, WEEK, 5, []);
    expect(full).toBeNull();
    expect(starterWeek(full, WEEK, 4, ["2026-12-20"])).toBeNull();
  });

  it("starts afresh when another week comes on screen", () => {
    expect(starterWeek(WEEK, "2026-12-21", 0, openDays("2026-12-21", TODAY, []))).toBe(
      "2026-12-21",
    );
  });

  it("closes when the week on screen changes to one already planned", () => {
    expect(starterWeek(WEEK, "2026-12-21", 1, ["2026-12-22"])).toBeNull();
  });
});

const soup: Meal = { id: "soup", name: "Soup", ingredients: [], note: null, forgotten: false };
const on = (day: string) => ({ id: day, mealId: "soup", day, cook: null });

describe("what the starter offers", () => {
  const cooked = on("2026-11-02");

  it("has the open days and the meals cooked before", () => {
    const offer = starterOffer(WEEK, TODAY, { meals: [soup], plannedMeals: [cooked] });
    expect(offer).toEqual({ days: openDays(WEEK, TODAY, []), chips: [soup] });
  });

  it("has nothing for a full week, or before anything was cooked", () => {
    const full = [cooked, ...openDays(WEEK, TODAY, []).map(on)];
    expect(starterOffer(WEEK, TODAY, { meals: [soup], plannedMeals: full })).toBeNull();
    expect(starterOffer(WEEK, TODAY, { meals: [soup], plannedMeals: [] })).toBeNull();
  });
});
