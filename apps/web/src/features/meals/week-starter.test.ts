import { describe, expect, it } from "vitest";

import { nextStarter, openDays } from "./week-starter.ts";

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

describe("nextStarter", () => {
  const open = openDays(WEEK, TODAY, []);

  it("opens on a week with nothing planned and days left", () => {
    expect(nextStarter(null, WEEK, 0, open)).toEqual({ week: WEEK, open: true });
  });

  it("stays shut on a week that already has a lunch planned", () => {
    expect(nextStarter(null, WEEK, 1, open.slice(1))).toEqual({ week: WEEK, open: false });
  });

  it("stays shut on a week gone by, with nothing to fill", () => {
    expect(nextStarter(null, "2026-12-07", 0, [])).toEqual({ week: "2026-12-07", open: false });
  });

  it("stays open while the week fills", () => {
    const opened = nextStarter(null, WEEK, 0, open);
    expect(nextStarter(opened, WEEK, 2, open.slice(2))).toEqual({ week: WEEK, open: true });
  });

  it("closes once no day is left, and doesn't open again in that week", () => {
    const opened = nextStarter(null, WEEK, 0, open);
    const full = nextStarter(opened, WEEK, 5, []);
    expect(full.open).toBe(false);
    expect(nextStarter(full, WEEK, 4, ["2026-12-20"]).open).toBe(false);
  });

  it("starts afresh when another week comes on screen", () => {
    const shut = { week: WEEK, open: false };
    expect(nextStarter(shut, "2026-12-21", 0, openDays("2026-12-21", TODAY, [])).open).toBe(true);
  });
});
