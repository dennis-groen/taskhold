import { describe, expect, it } from "vitest";

import type { FixedRepeatInput, RepeatInput } from "./chores.api.ts";
import {
  anchored,
  fixedDayChoices,
  fixedDueOn,
  repeatLabel,
  sameRepeat,
  scheduleOf,
} from "./chore-dates.ts";

describe("chore repeats", () => {
  // The rules themselves are the API's (chore-schedule.ts) and tested there
  it("hands the rules a chore's dates as calendar days", () => {
    const schedule = scheduleOf({
      repeat: { kind: "rolling", every: 1, unit: "week" },
      dueOn: "2026-11-09",
      lastCompletion: {
        id: "1",
        completedBy: null,
        completedOn: "2026-11-02",
        skipped: true,
        createdAt: "2026-11-02T08:00:00Z",
      },
    });
    expect(schedule.dueOn?.equals(Temporal.PlainDate.from("2026-11-09"))).toBe(true);
    expect(schedule.last?.on.equals(Temporal.PlainDate.from("2026-11-02"))).toBe(true);
    expect(schedule.last?.skipped).toBe(true);
    expect(scheduleOf({ repeat: null, dueOn: null, lastCompletion: null })).toEqual({
      repeat: null,
      dueOn: null,
      last: null,
    });
  });

  it("describes how often a chore repeats", () => {
    expect(repeatLabel({ every: 1, unit: "day" })).toBe("Every day");
    expect(repeatLabel({ every: 1, unit: "week" })).toBe("Every week");
    expect(repeatLabel({ every: 3, unit: "day" })).toBe("Every 3 days");
    expect(repeatLabel({ every: 2, unit: "week" })).toBe("Every 2 weeks");
  });

  it.each<[RepeatInput, string]>([
    [{ kind: "fixed", unit: "week", every: 1, days: [1, 4] }, "Every Mon and Thu"],
    [{ kind: "fixed", unit: "week", every: 2, days: [2] }, "Every other Tue"],
    [{ kind: "fixed", unit: "week", every: 3, days: [5] }, "Every 3 weeks on Fri"],
    [{ kind: "fixed", unit: "week", every: 1, days: [1, 2, 3, 4, 5, 6, 7] }, "Every day"],
    [{ kind: "fixed", unit: "month", every: 1, days: [1] }, "Monthly on the 1st"],
    [{ kind: "fixed", unit: "month", every: 1, days: [22] }, "Monthly on the 22nd"],
    [{ kind: "fixed", unit: "month", every: 1, days: [13] }, "Monthly on the 13th"],
    [{ kind: "fixed", unit: "month", every: 1, days: [-1] }, "Monthly on the last day"],
  ])("describes a fixed repeat: %o", (repeat, label) => {
    expect(repeatLabel(repeat)).toBe(label);
  });

  it("hands the rules a fixed repeat's anchor as a calendar day", () => {
    const schedule = scheduleOf({
      repeat: { kind: "fixed", unit: "week", every: 2, days: [1], anchor: "2026-11-02" },
      dueOn: "2026-11-16",
      lastCompletion: null,
    });
    expect(schedule.repeat).toMatchObject({ anchor: Temporal.PlainDate.from("2026-11-02") });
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
});
