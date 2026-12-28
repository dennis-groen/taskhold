import { Temporal as PolyfilledTemporal } from "temporal-polyfill";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  groupCount,
  daysBetween,
  onDay,
  dueGroup,
  pastDateLabel,
  pastDayPhrase,
  pickedDate,
} from "./dates.ts";

// Browsers without Temporal (Safari) run these helpers on the polyfill, so check both
describe.each([
  ["native Temporal", globalThis.Temporal],
  ["temporal-polyfill", PolyfilledTemporal],
])("with %s", (_name, implementation) => {
  beforeAll(() => vi.stubGlobal("Temporal", implementation));
  afterAll(() => vi.unstubAllGlobals());

  const today = "2026-11-01"; // a Sunday

  it("says when something past happened, to follow a verb", () => {
    expect(pastDayPhrase(today, today)).toBe("today");
    expect(pastDayPhrase("2026-10-31", today)).toBe("yesterday");
    expect(pastDayPhrase("2026-10-27", today)).toBe("on Tuesday");
    expect(pastDayPhrase("2026-10-14", today)).toBe("on 14 Oct");
    expect(pastDayPhrase("2025-11-14", today)).toBe("on 14 Nov 2025");
  });

  it("counts whole days between dates, across daylight saving changes", () => {
    expect(daysBetween(today, "2026-11-04")).toBe(3);
    expect(daysBetween(today, "2026-10-28")).toBe(-4);
    expect(daysBetween("2026-03-28", "2026-03-30")).toBe(2);
  });

  it("groups due dates relative to today", () => {
    expect(dueGroup("2026-10-31", today)).toBe("overdue");
    expect(dueGroup(today, today)).toBe("today");
    expect(dueGroup("2026-11-07", today)).toBe("week");
    expect(dueGroup("2026-11-08", today)).toBe("later");
    expect(dueGroup(null, today)).toBe("anytime");
  });

  it("labels past dates", () => {
    expect(pastDateLabel(today, today)).toBe("today");
    expect(pastDateLabel("2026-10-31", today)).toBe("yesterday");
    expect(pastDateLabel("2026-10-27", today)).toBe("5 days ago");
    expect(pastDateLabel("2026-10-14", today)).toBe("Wed 14 Oct");
  });
});

describe("a picked date in its field", () => {
  it("shows the weekday, and the year only when it's far off", () => {
    expect(pickedDate("2026-12-29", "2026-12-23")).toBe("Tue 29 Dec");
    expect(pickedDate("2027-01-04", "2026-12-23")).toBe("Mon 4 Jan");
    expect(pickedDate("2027-12-01", "2026-12-23")).toBe("Wed 1 Dec 2027");
    expect(pickedDate("2025-12-24", "2026-12-23")).toBe("Wed 24 Dec 2025");
  });
});

describe("the count beside a group's heading", () => {
  const open = { done: false };
  const ticked = { done: true };

  it("leaves out a row just ticked in what's due, as the page's header does", () => {
    expect(groupCount("overdue", [open, ticked])).toEqual({ count: 1, late: true });
    expect(groupCount("overdue", [ticked])).toEqual({ count: "All done", late: false });
    expect(groupCount("today", [open, open, ticked])).toEqual({ count: "2 left", late: false });
  });

  it("counts every row in what isn't due yet", () => {
    expect(groupCount("week", [open, ticked])).toEqual({ count: 2, late: false });
  });
});

describe("onDay", () => {
  it("reads a due label after a verb", () => {
    expect(onDay("Tomorrow")).toBe("tomorrow");
    expect(onDay("Mon 22 Dec")).toBe("on Mon 22 Dec");
  });
});
