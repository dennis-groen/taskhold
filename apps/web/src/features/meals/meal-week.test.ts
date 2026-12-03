import { describe, expect, it } from "vitest";

import { canShowWeek, shiftWeek, shownWeek, weekDays, weekOf } from "./meal-week.ts";

describe("the week", () => {
  it("runs Monday to Sunday", () => {
    // Thursday 3 December 2026
    expect(weekOf("2026-12-03")).toBe("2026-11-30");
    expect(weekDays("2026-11-30")).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
  });

  it("starts on the day itself on a Monday, and the Monday before on a Sunday", () => {
    expect(weekOf("2026-11-30")).toBe("2026-11-30");
    expect(weekOf("2026-12-06")).toBe("2026-11-30");
  });
});

describe("the week shown", () => {
  it("is this week and today unless the address says otherwise", () => {
    expect(shownWeek({}, "2026-12-03")).toEqual({ week: "2026-11-30", day: "2026-12-03" });
  });

  it("picks the Monday of another week, unless a day in it was picked", () => {
    expect(shownWeek({ week: "2026-12-09" }, "2026-12-03")).toEqual({
      week: "2026-12-07",
      day: "2026-12-07",
    });
    expect(shownWeek({ week: "2026-12-07", day: "2026-12-10" }, "2026-12-03")).toEqual({
      week: "2026-12-07",
      day: "2026-12-10",
    });
  });
});

describe("how far the weeks go", () => {
  it("goes back and ahead about a year, as far as the household's lunches are kept", () => {
    const today = "2026-12-03";
    expect(canShowWeek(shiftWeek("2026-11-30", -52), today)).toBe(true);
    expect(canShowWeek(shiftWeek("2026-11-30", -54), today)).toBe(false);
    expect(canShowWeek(shiftWeek("2026-11-30", 52), today)).toBe(true);
    expect(canShowWeek(shiftWeek("2026-11-30", 54), today)).toBe(false);
  });
});
