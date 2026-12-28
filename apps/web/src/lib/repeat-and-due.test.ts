import { describe, expect, it } from "vitest";

import {
  draftOf,
  everyFrom,
  pickDue,
  pickFixedUnit,
  pickKind,
  pickMonthlyOn,
  pickRepeat,
  type RepeatAndDue,
  type RepeatDraft,
} from "./repeat-and-due.ts";
import type { FixedRepeatInput, RepeatInput } from "./repeat-rules.ts";

// 2026-11-28 is a Saturday
const TODAY = "2026-11-28";
const WEEKLY: RepeatInput = { kind: "rolling", every: 1, unit: "week" };
const EVERY_3_DAYS: RepeatInput = { kind: "rolling", every: 3, unit: "day" };
const SATURDAYS: FixedRepeatInput = { kind: "fixed", unit: "week", every: 1, days: [6] };
const MONDAYS: FixedRepeatInput = { kind: "fixed", unit: "week", every: 1, days: [1] };
const OTHER_MONDAYS: FixedRepeatInput = { ...MONDAYS, every: 2 };

const picked = ({ repeat, dueOn }: RepeatDraft): RepeatAndDue => ({ repeat, dueOn });
const pick = (from: RepeatAndDue, next: RepeatInput | null) =>
  picked(pickRepeat(draftOf(from), next, TODAY));

describe("changing a chore's repeat rule and due date together", () => {
  it("switching to fixed starts on the first fixed day from today, whatever the date was", () => {
    // 2026-12-05 is a Saturday too, but switching kind ignores the old date
    expect(pick({ repeat: WEEKLY, dueOn: "2026-12-05" }, SATURDAYS)).toEqual({
      repeat: SATURDAYS,
      dueOn: "2026-11-28",
    });
    expect(pick({ repeat: null, dueOn: null }, MONDAYS)).toEqual({
      repeat: MONDAYS,
      dueOn: "2026-11-30",
    });
  });

  it("changing a fixed rule keeps a due date still on its days and not past, and moves one that isn't", () => {
    const saturdaysAndMondays: FixedRepeatInput = { ...SATURDAYS, days: [1, 6] };
    // 2026-12-07 is a Monday
    const monday = { repeat: MONDAYS, dueOn: "2026-12-07" };
    expect(pick(monday, saturdaysAndMondays).dueOn).toBe("2026-12-07");
    expect(pick(monday, SATURDAYS).dueOn).toBe("2026-11-28");
    // A past Monday moves on
    expect(pick({ repeat: MONDAYS, dueOn: "2026-11-23" }, saturdaysAndMondays).dueOn).toBe(TODAY);
  });

  it("switching to rolling uses today when there was no date, and keeps one there was", () => {
    expect(pick({ repeat: null, dueOn: null }, WEEKLY).dueOn).toBe(TODAY);
    expect(pick({ repeat: null, dueOn: "2026-12-10" }, WEEKLY).dueOn).toBe("2026-12-10");
  });

  it("switching to once keeps the date", () => {
    expect(pick({ repeat: SATURDAYS, dueOn: "2026-12-05" }, null)).toEqual({
      repeat: null,
      dueOn: "2026-12-05",
    });
  });
});

describe("looking at another rule and coming back", () => {
  it("gives the due date back, a late one too, whichever rules were looked at", () => {
    for (const dueOn of ["2026-11-20", "2027-01-04"]) {
      const chore = { repeat: EVERY_3_DAYS, dueOn };
      let draft = pickKind(draftOf(chore), "fixed", TODAY);
      expect(draft.dueOn).not.toBe(dueOn);
      draft = pickFixedUnit(draft, "month", TODAY);
      draft = pickKind(draft, "once", TODAY);
      expect(draft.dueOn).toBe(dueOn);
      expect(picked(pickKind(draft, "every", TODAY))).toEqual(chore);
    }
  });

  it("gives a rule on set days back with its weeks and its date", () => {
    const bins = { repeat: OTHER_MONDAYS, dueOn: "2026-12-07" };
    const looked = pickKind(draftOf(bins), "every", TODAY);
    expect(picked(pickKind(looked, "fixed", TODAY))).toEqual(bins);
    const monthly = pickFixedUnit(draftOf(bins), "month", TODAY);
    expect(monthly.repeat).toEqual({ kind: "fixed", unit: "month", every: 1, days: [7] });
    expect(picked(pickFixedUnit(monthly, "week", TODAY))).toEqual(bins);
  });

  it("goes back to no date for a one-off chore that had none", () => {
    const weekly = pickKind(draftOf({ repeat: null, dueOn: null }), "every", TODAY);
    expect(weekly.dueOn).toBe(TODAY);
    expect(pickKind(weekly, "once", TODAY).dueOn).toBeNull();
  });

  it("changes nothing when the kind already picked is tapped again", () => {
    const draft = draftOf({ repeat: EVERY_3_DAYS, dueOn: TODAY });
    expect(pickKind(draft, "every", TODAY)).toBe(draft);
  });
});

describe("making something with a picked date repeat on set days", () => {
  it("starts on that date, whichever way it's said", () => {
    // 2027-03-01 is March's first Monday
    const dueOn = "2027-03-01";
    const weekly = pickKind(draftOf({ repeat: null, dueOn }), "fixed", TODAY);
    const monthly = pickFixedUnit(weekly, "month", TODAY);
    const weekday = pickMonthlyOn(monthly, "weekday", TODAY);
    expect([weekly, monthly, weekday].map((draft) => draft.dueOn)).toEqual([dueOn, dueOn, dueOn]);
    expect(weekday.repeat).toMatchObject({ week: 1, weekday: 1 });
  });
});

describe("switching a monthly rule between a date and a weekday", () => {
  // 2026-11-28 is the month's fourth Saturday
  const on28th: FixedRepeatInput = { kind: "fixed", unit: "month", every: 3, days: [28] };

  it("says the due date the other way, keeping the date and how many months", () => {
    const weekday = pickMonthlyOn(draftOf({ repeat: on28th, dueOn: TODAY }), "weekday", TODAY);
    expect(picked(weekday)).toEqual({
      repeat: { kind: "fixed", unit: "month", every: 3, week: 4, weekday: 6 },
      dueOn: TODAY,
    });
    expect(picked(pickMonthlyOn(weekday, "date", TODAY))).toEqual({ repeat: on28th, dueOn: TODAY });
  });

  it("calls a month's fifth weekday its last, as not every month has one", () => {
    // 2026-11-30 is November's fifth Monday
    const draft = draftOf({ repeat: { ...on28th, days: [-1] }, dueOn: "2026-11-30" });
    expect(pickMonthlyOn(draft, "weekday", TODAY).repeat).toMatchObject({ week: -1, weekday: 1 });
  });

  it("changes nothing when what's picked is tapped again", () => {
    const draft = draftOf({ repeat: on28th, dueOn: TODAY });
    expect(pickMonthlyOn(draft, "date", TODAY)).toBe(draft);
  });
});

describe("a due date picked by hand", () => {
  it("stays when another rule is picked after it", () => {
    const fixed = pickKind(draftOf({ repeat: WEEKLY, dueOn: "2026-12-10" }), "fixed", TODAY);
    const chosen = pickDue(fixed, "2026-12-17", TODAY);
    expect(pickKind(chosen, "every", TODAY)).toMatchObject({ repeat: WEEKLY, dueOn: "2026-12-17" });
  });

  it("never leaves a set-days rule due off its days", () => {
    const weekly = pickKind(draftOf({ repeat: MONDAYS, dueOn: "2026-12-07" }), "every", TODAY);
    // A Thursday, so Mondays start on their first from today
    const chosen = pickDue(weekly, "2026-12-10", TODAY);
    expect(picked(pickKind(chosen, "fixed", TODAY))).toEqual({
      repeat: MONDAYS,
      dueOn: "2026-11-30",
    });
  });

  it("can be cleared for a one-off chore only: a repeating one goes back to today", () => {
    const later = "2026-12-10";
    expect(pickDue(draftOf({ repeat: null, dueOn: later }), null, TODAY).dueOn).toBeNull();
    expect(pickDue(draftOf({ repeat: WEEKLY, dueOn: later }), null, TODAY).dueOn).toBe(TODAY);
  });
});

describe("typing how often", () => {
  it("takes whole numbers up to a year, and nothing else", () => {
    expect(everyFrom("90", 365)).toBe(90);
    for (const typed of ["", "0", "1.5", "-2", "366", "x"]) {
      expect(everyFrom(typed, 365), typed).toBeNull();
    }
  });
});
