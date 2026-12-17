// The rules about a trip's days on their own, without the database. away.test.ts covers the routes
// that carry them out.
import { describe, expect, it } from "vitest";

import type { Trip } from "./away.schema.ts";
import {
  clashingTrip,
  comeHome,
  editProblem,
  isOnTripOn,
  isSplitOf,
  newTripProblem,
} from "./trip-days.ts";

const date = (text: string) => Temporal.PlainDate.from(text);
const today = date("2026-11-09");

/** A trip; the defaults are a trip "me" is on, from the 5th to the 15th */
function trip(
  overrides: { id?: string; firstDay?: string; lastDay?: string; memberIds?: string[] } = {},
): Trip {
  return {
    id: overrides.id ?? "trip",
    firstDay: date(overrides.firstDay ?? "2026-11-05"),
    lastDay: date(overrides.lastDay ?? "2026-11-15"),
    memberIds: overrides.memberIds ?? ["me"],
  };
}

describe("comeHome, for everyone", () => {
  it.each([
    ["starts today", "2026-11-09"],
    ["starts later", "2026-11-12"],
  ])("drops a trip that hasn't started (%s)", (_, firstDay) => {
    expect(comeHome(trip({ firstDay, lastDay: "2026-11-20" }), today)).toEqual({ kind: "drop" });
  });

  it("makes yesterday the last day of a trip under way", () => {
    expect(comeHome(trip(), today)).toEqual({ kind: "shorten", lastDay: date("2026-11-08") });
  });

  it("shortens a trip that ends today", () => {
    expect(comeHome(trip({ lastDay: "2026-11-09" }), today)).toEqual({
      kind: "shorten",
      lastDay: date("2026-11-08"),
    });
  });

  it.each([["2026-11-08"], ["2026-11-07"]])(
    "leaves a trip that already ends by yesterday (%s)",
    (lastDay) => {
      expect(comeHome(trip({ lastDay }), today)).toEqual({ kind: "unchanged" });
    },
  );
});

describe("comeHome, alone", () => {
  const alone = { person: "me" };

  it("is coming home for everyone when they're the only one on it", () => {
    expect(comeHome(trip(), today, alone)).toEqual({
      kind: "shorten",
      lastDay: date("2026-11-08"),
    });
    expect(comeHome(trip({ firstDay: "2026-11-09" }), today, alone)).toEqual({ kind: "drop" });
  });

  it("takes them off a trip that hasn't started, with no days of their own", () => {
    const planned = trip({ firstDay: "2026-11-09", memberIds: ["me", "partner"] });
    expect(comeHome(planned, today, alone)).toEqual({
      kind: "leave",
      others: ["partner"],
      ownDays: null,
    });
  });

  it("keeps their days so far, up to yesterday, as their own", () => {
    expect(comeHome(trip({ memberIds: ["me", "partner"] }), today, alone)).toEqual({
      kind: "leave",
      others: ["partner"],
      ownDays: { firstDay: date("2026-11-05"), lastDay: date("2026-11-08") },
    });
  });

  it("keeps the last day of a trip that ended before yesterday", () => {
    const over = trip({ lastDay: "2026-11-07", memberIds: ["partner", "me", "child"] });
    expect(comeHome(over, today, alone)).toEqual({
      kind: "leave",
      others: ["partner", "child"],
      ownDays: { firstDay: date("2026-11-05"), lastDay: date("2026-11-07") },
    });
  });
});

describe("clashingTrip", () => {
  const mine = trip({
    firstDay: "2026-11-10",
    lastDay: "2026-11-12",
    memberIds: ["me", "partner"],
  });

  it.each([
    ["sharing its first day", "2026-11-05", "2026-11-10"],
    ["sharing its last day", "2026-11-12", "2026-11-20"],
    ["inside it", "2026-11-11", "2026-11-11"],
  ])("finds a trip with a shared member %s", (_, firstDay, lastDay) => {
    const other = trip({ id: "other", firstDay, lastDay, memberIds: ["partner"] });
    expect(clashingTrip(mine, [other])).toBe(other);
  });

  it.each([
    ["the day before", "2026-11-01", "2026-11-09"],
    ["the day after", "2026-11-13", "2026-11-20"],
  ])("lets a trip end or start %s", (_, firstDay, lastDay) => {
    const other = trip({ id: "other", firstDay, lastDay, memberIds: ["me"] });
    expect(clashingTrip(mine, [other])).toBeUndefined();
  });

  it("lets someone else be away on the same days", () => {
    const other = trip({
      id: "other",
      firstDay: "2026-11-10",
      lastDay: "2026-11-12",
      memberIds: ["child"],
    });
    expect(clashingTrip(mine, [other])).toBeUndefined();
  });

  it("doesn't count the trip itself", () => {
    expect(clashingTrip(mine, [{ ...mine }])).toBeUndefined();
  });
});

describe("isSplitOf", () => {
  const shared = trip({ memberIds: ["partner"] });
  const split = (overrides: Parameters<typeof trip>[0] = {}) =>
    trip({ id: "own", lastDay: "2026-11-08", ...overrides });

  it("recognises the trip coming home alone made", () => {
    expect(isSplitOf(split(), shared, "me")).toBe(true);
    expect(isSplitOf(split({ lastDay: "2026-11-15" }), shared, "me")).toBe(true);
  });

  it.each([
    ["someone else's", { memberIds: ["partner"] }],
    ["with someone else on it", { memberIds: ["me", "child"] }],
    ["starting later", { firstDay: "2026-11-06" }],
    ["lasting longer", { lastDay: "2026-11-16" }],
  ])("doesn't fold back a trip %s", (_, overrides) => {
    expect(isSplitOf(split(overrides), shared, "me")).toBe(false);
  });
});

describe("editProblem", () => {
  const utcToday = today;
  const check = (current: Trip, edit: Parameters<typeof editProblem>[1]) =>
    editProblem(
      current,
      edit,
      {
        ...current,
        firstDay: edit.firstDay ?? current.firstDay,
        lastDay: edit.lastDay ?? current.lastDay,
        memberIds: edit.memberIds ?? current.memberIds,
      },
      utcToday,
    );
  const underWay = trip({ memberIds: ["me", "partner"] });
  const planned = trip({ firstDay: "2026-11-12", lastDay: "2026-11-20" });

  it("keeps the first day and who's going of a trip under way", () => {
    expect(check(underWay, { firstDay: date("2026-11-06") })).toBe("alreadyAway");
    expect(check(underWay, { memberIds: ["me"] })).toBe("alreadyAway");
  });

  it("lets a trip under way change its days still to come", () => {
    expect(check(underWay, { lastDay: date("2026-11-20") })).toBeNull();
    expect(
      check(underWay, { firstDay: date("2026-11-05"), memberIds: ["partner", "me"] }),
    ).toBeNull();
  });

  it("treats a trip starting on the UTC date as not under way", () => {
    const starting = trip({ firstDay: "2026-11-09", lastDay: "2026-11-12" });
    expect(check(starting, { memberIds: ["me", "partner"] })).toBeNull();
  });

  it("can move the first day back to the earliest today anywhere, not before", () => {
    expect(check(planned, { firstDay: date("2026-11-08") })).toBeNull();
    expect(check(planned, { firstDay: date("2026-11-07") })).toBe("startsInThePast");
  });

  it("can't set a last day before the earliest today anywhere", () => {
    const starting = trip({ firstDay: "2026-11-09", lastDay: "2026-11-12" });
    expect(check(starting, { lastDay: date("2026-11-07") })).toBe("startsInThePast");
  });

  it("keeps the days in order", () => {
    expect(check(planned, { lastDay: date("2026-11-11") })).toBe("daysOutOfOrder");
    expect(check(planned, { firstDay: date("2026-11-21") })).toBe("daysOutOfOrder");
  });

  it("lasts a year at most", () => {
    expect(check(planned, { lastDay: date("2027-11-12") })).toBeNull();
    expect(check(planned, { lastDay: date("2027-11-13") })).toBe("daysOutOfOrder");
  });
});

const startingOn = (firstDay: string) => ({
  firstDay: date(firstDay),
  lastDay: date("2026-11-20"),
});

describe("newTripProblem", () => {
  it("can start on the earliest today anywhere, not before", () => {
    expect(newTripProblem(startingOn("2026-11-08"), today)).toBeNull();
    expect(newTripProblem(startingOn("2026-11-07"), today)).toBe("startsInThePast");
  });
});

describe("isOnTripOn", () => {
  it.each([
    ["the first day", "2026-11-05", true],
    ["the last day", "2026-11-15", true],
    ["the day before", "2026-11-04", false],
    ["the day after", "2026-11-16", false],
  ])("counts someone on it on %s: %s", (_, day, expected) => {
    expect(isOnTripOn(trip(), "me", date(day))).toBe(expected);
  });

  it("doesn't count someone who isn't on it", () => {
    expect(isOnTripOn(trip(), "partner", date("2026-11-10"))).toBe(false);
  });
});
