import { describe, expect, it } from "vitest";

import {
  canShowWeek,
  dayToPlan,
  planLabel,
  shiftWeek,
  shownWeek,
  weekDays,
  weekOf,
} from "./meal-week.ts";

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

  it("picks the next day with nothing planned when today has a meal", () => {
    expect(shownWeek({}, "2026-12-03", ["2026-12-03"])).toEqual({
      week: "2026-11-30",
      day: "2026-12-04",
    });
    // A day the address picks stays picked, planned or not
    expect(shownWeek({ day: "2026-12-03" }, "2026-12-03", ["2026-12-03"]).day).toBe("2026-12-03");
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

describe("the day a week opens on", () => {
  // Thursday 3 December 2026
  const today = "2026-12-03";

  it("is the first day from today on with nothing planned", () => {
    expect(dayToPlan("2026-11-30", today, ["2026-12-03", "2026-12-04"])).toBe("2026-12-05");
  });

  it("is the first day with nothing planned in a week ahead", () => {
    expect(dayToPlan("2026-12-07", today, ["2026-12-07"])).toBe("2026-12-08");
  });

  it("is the first day with nothing planned in a past week", () => {
    expect(dayToPlan("2026-11-23", today, ["2026-11-23", "2026-11-24"])).toBe("2026-11-25");
  });

  it("is today, or the Monday, when every day has a meal", () => {
    const full = weekDays("2026-11-30");
    expect(dayToPlan("2026-11-30", today, full)).toBe(today);
    expect(dayToPlan("2026-12-07", today, weekDays("2026-12-07"))).toBe("2026-12-07");
  });
});

describe("what the dock's field says", () => {
  const today = "2026-12-03";

  it("names today, or a day of this week", () => {
    expect(planLabel("2026-12-03", today, false)).toBe("Plan today's lunch");
    expect(planLabel("2026-12-05", today, false)).toBe("Plan Saturday's lunch");
  });

  it("gives the date for a day in another week, which a weekday alone leaves unclear", () => {
    expect(planLabel("2026-12-07", today, false)).toBe("Plan lunch for Mon 7 Dec");
    expect(planLabel("2026-11-16", today, false)).toBe("Plan lunch for Mon 16 Nov");
  });

  it("changes a day that already has a meal", () => {
    expect(planLabel("2026-12-03", today, true)).toBe("Change today's lunch");
    expect(planLabel("2026-12-07", today, true)).toBe("Change lunch for Mon 7 Dec");
  });
});
