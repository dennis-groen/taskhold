import { describe, expect, it } from "vitest";

import type { FixedRepeatInput, RepeatInput } from "./chores.api.ts";
import { chooseRepeat, fixedRuleFor, problemWith } from "./repeat-and-due.ts";

// 2026-11-28 is a Saturday
const TODAY = "2026-11-28";
const WEEKLY: RepeatInput = { kind: "rolling", every: 1, unit: "week" };
const SATURDAYS: FixedRepeatInput = { kind: "fixed", unit: "week", every: 1, days: [6] };
const MONDAYS: FixedRepeatInput = { kind: "fixed", unit: "week", every: 1, days: [1] };

describe("changing a chore's repeat rule and due date together", () => {
  it("switching to fixed starts on the first fixed day from today, whatever the date was", () => {
    // 2026-12-05 is a Saturday too, but switching kind ignores the old date
    expect(chooseRepeat({ repeat: WEEKLY, dueOn: "2026-12-05" }, SATURDAYS, TODAY)).toEqual({
      repeat: SATURDAYS,
      dueOn: "2026-11-28",
    });
    expect(chooseRepeat({ repeat: null, dueOn: null }, MONDAYS, TODAY)).toEqual({
      repeat: MONDAYS,
      dueOn: "2026-11-30",
    });
  });

  it("changing a fixed rule keeps a due date still on its days and not past, and moves one that isn't", () => {
    const saturdaysAndMondays: FixedRepeatInput = { ...SATURDAYS, days: [1, 6] };
    // 2026-12-07 is a Monday
    expect(
      chooseRepeat({ repeat: MONDAYS, dueOn: "2026-12-07" }, saturdaysAndMondays, TODAY).dueOn,
    ).toBe("2026-12-07");
    expect(chooseRepeat({ repeat: MONDAYS, dueOn: "2026-12-07" }, SATURDAYS, TODAY).dueOn).toBe(
      "2026-11-28",
    );
    // A past Monday moves on
    expect(chooseRepeat({ repeat: MONDAYS, dueOn: "2026-11-23" }, MONDAYS, TODAY).dueOn).toBe(
      "2026-11-30",
    );
  });

  it("switching to rolling uses today when there was no date, and keeps one there was", () => {
    expect(chooseRepeat({ repeat: null, dueOn: null }, WEEKLY, TODAY)).toEqual({
      repeat: WEEKLY,
      dueOn: TODAY,
    });
    expect(chooseRepeat({ repeat: null, dueOn: "2026-12-10" }, WEEKLY, TODAY)).toEqual({
      repeat: WEEKLY,
      dueOn: "2026-12-10",
    });
  });

  it("switching to once keeps the date", () => {
    expect(chooseRepeat({ repeat: SATURDAYS, dueOn: "2026-12-05" }, null, TODAY)).toEqual({
      repeat: null,
      dueOn: "2026-12-05",
    });
    expect(chooseRepeat({ repeat: WEEKLY, dueOn: null }, null, TODAY)).toEqual({
      repeat: null,
      dueOn: null,
    });
  });

  it("starts set days with the remembered rule, else weekly on the due date's or today's weekday", () => {
    expect(fixedRuleFor({ repeat: WEEKLY, dueOn: "2026-11-30" }, TODAY, SATURDAYS)).toBe(SATURDAYS);
    expect(fixedRuleFor({ repeat: WEEKLY, dueOn: "2026-11-30" }, TODAY)).toEqual(MONDAYS);
    expect(fixedRuleFor({ repeat: null, dueOn: null }, TODAY)).toEqual(SATURDAYS);
  });

  it("says why it can't be saved yet", () => {
    expect(problemWith({ repeat: WEEKLY, dueOn: null })).toBe("due");
    expect(problemWith({ repeat: SATURDAYS, dueOn: null })).toBe("due");
    expect(problemWith({ repeat: { ...WEEKLY, every: 0 }, dueOn: TODAY })).toBe("every");
    expect(problemWith({ repeat: { ...WEEKLY, every: 1.5 }, dueOn: TODAY })).toBe("every");
    expect(problemWith({ repeat: SATURDAYS, dueOn: TODAY })).toBeNull();
    expect(problemWith({ repeat: null, dueOn: null })).toBeNull();
  });
});
