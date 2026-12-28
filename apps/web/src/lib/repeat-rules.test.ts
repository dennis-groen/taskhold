import { describe, expect, it } from "vitest";

import {
  anchored,
  fixedDayChoices,
  fixedDueOn,
  monthWeekdayAround,
  repeatLabel,
  sameRepeat,
  type FixedRepeatInput,
  type RepeatInput,
} from "./repeat-rules.ts";

describe("repeat rules", () => {
  // The rules themselves are the API's (chore-schedule.ts) and tested there

  it.each<[RepeatInput, string]>([
    [{ kind: "fixed", unit: "week", every: 1, days: [1, 4] }, "Every Mon and Thu"],
    [{ kind: "fixed", unit: "week", every: 2, days: [2] }, "Every other Tue"],
    [{ kind: "fixed", unit: "week", every: 3, days: [5] }, "Every 3 weeks on Fri"],
    [{ kind: "fixed", unit: "week", every: 1, days: [1, 2, 3, 4, 5, 6, 7] }, "Every day"],
    [{ kind: "fixed", unit: "month", every: 1, days: [1] }, "Monthly on the 1st"],
    [{ kind: "fixed", unit: "month", every: 1, days: [22] }, "Monthly on the 22nd"],
    [{ kind: "fixed", unit: "month", every: 1, days: [13] }, "Monthly on the 13th"],
    [{ kind: "fixed", unit: "month", every: 1, days: [-1] }, "Monthly on the last day"],
    [{ kind: "fixed", unit: "month", every: 3, days: [1] }, "Every 3 months on the 1st"],
    [{ kind: "fixed", unit: "month", every: 1, week: 1, weekday: 1 }, "Monthly on the first Mon"],
    [
      { kind: "fixed", unit: "month", every: 6, week: -1, weekday: 5 },
      "Every 6 months on the last Fri",
    ],
  ])("describes a fixed repeat: %o", (repeat, label) => {
    expect(repeatLabel(repeat)).toBe(label);
  });

  it("anchors a fixed rule on the due date it's set with", () => {
    const rule: RepeatInput = { kind: "fixed", unit: "week", every: 2, days: [1] };
    expect(anchored(rule, "2026-11-16")).toEqual({ ...rule, anchor: "2026-11-16" });
    expect(anchored({ every: 3, unit: "day" }, "2026-11-16")).toEqual({
      kind: "rolling",
      every: 3,
      unit: "day",
    });
    expect(anchored(null, null)).toBeNull();
  });

  it("offers the next fixed days to start on, any week of a fortnight", () => {
    // 2026-11-28 is a Saturday
    const rule: FixedRepeatInput = { kind: "fixed", unit: "week", every: 2, days: [1, 6] };
    expect(fixedDayChoices(rule, "2026-11-28", 3)).toEqual([
      "2026-11-28",
      "2026-11-30",
      "2026-12-05",
    ]);
    const lastDay: FixedRepeatInput = { kind: "fixed", unit: "month", every: 1, days: [-1] };
    expect(fixedDayChoices(lastDay, "2026-11-28", 2)).toEqual(["2026-11-30", "2026-12-31"]);
  });

  it("keeps a due date that's one of the rule's days, and otherwise moves to the first one", () => {
    // 2026-11-28 is a Saturday
    const saturdays: FixedRepeatInput = { kind: "fixed", unit: "week", every: 1, days: [6] };
    expect(fixedDueOn(saturdays, "2026-12-05", "2026-11-28")).toBe("2026-12-05");
    expect(fixedDueOn(saturdays, "2026-12-01", "2026-11-28")).toBe("2026-11-28");
    expect(fixedDueOn(saturdays, "2026-11-21", "2026-11-28")).toBe("2026-11-28");
    expect(fixedDueOn(saturdays, null, "2026-11-30")).toBe("2026-12-05");
  });

  it("compares rules without their anchors, reading a rule without a kind as rolling", () => {
    const fixed: FixedRepeatInput = { kind: "fixed", unit: "week", every: 1, days: [1] };
    expect(sameRepeat(fixed, { ...fixed, anchor: "2026-11-02" } as FixedRepeatInput)).toBe(true);
    expect(sameRepeat(fixed, { ...fixed, days: [1, 4] })).toBe(false);
    expect(
      sameRepeat({ every: 1, unit: "week" }, { kind: "rolling", every: 1, unit: "week" }),
    ).toBe(true);
    expect(sameRepeat({ kind: "rolling", every: 1, unit: "week" }, fixed)).toBe(false);
    expect(sameRepeat(null, null)).toBe(true);
  });

  it("tells monthly weekdays and dates apart", () => {
    const firstMonday: RepeatInput = {
      kind: "fixed",
      unit: "month",
      every: 1,
      week: 1,
      weekday: 1,
    };
    expect(sameRepeat(firstMonday, { ...firstMonday })).toBe(true);
    expect(sameRepeat(firstMonday, { ...firstMonday, week: 2 })).toBe(false);
    expect(sameRepeat(firstMonday, { ...firstMonday, weekday: 2 })).toBe(false);
    expect(sameRepeat(firstMonday, { kind: "fixed", unit: "month", every: 1, days: [1] })).toBe(
      false,
    );
  });

  it.each([
    // 2026-12-07 is the first Monday, 2026-12-31 the fifth Thursday
    ["2026-12-07", 1, 1],
    ["2026-12-28", 4, 1],
    ["2026-12-31", -1, 4],
  ])("says %s as a weekday of its month", (date, week, weekday) => {
    expect(monthWeekdayAround(date)).toMatchObject({ week, weekday, every: 1 });
  });
});
