import { describe, expect, it } from "vitest";

import type { Trip } from "./away.api.ts";
import { whatsWrong } from "./trip-rules.ts";

const today = "2026-12-15";
const members = [
  { id: "me", name: "Dennis Groen", image: null },
  { id: "sam", name: "Sam Lee", image: null },
];
const ours: Trip = {
  id: "t1",
  firstDay: "2026-12-12",
  lastDay: "2026-12-20",
  memberIds: ["me", "sam"],
};
const context = { trip: null, trips: [ours], members, viewerId: "me", today };

describe("whatsWrong", () => {
  it("takes days from today on with the planner going", () => {
    const input = { firstDay: "2026-12-22", lastDay: "2026-12-24", memberIds: ["me"] };
    expect(whatsWrong(input, context)).toBeNull();
  });

  it("asks for a first day from today on", () => {
    const input = { firstDay: "2026-12-14", lastDay: "2026-12-24", memberIds: ["me"] };
    expect(whatsWrong(input, context)?.field).toBe("firstDay");
  });

  it("keeps the planner on their own time away, until they come off one still to come", () => {
    const input = { firstDay: "2026-12-22", lastDay: "2026-12-24", memberIds: ["sam"] };
    expect(whatsWrong(input, context)?.field).toBe("who");
    // Under way, coming off it is I'm home; before it starts, they're simply not going
    const edited = { ...ours, memberIds: ["sam"] };
    expect(whatsWrong(edited, { ...context, trip: ours })).toEqual({
      field: "who",
      message: "Back already? Tap I'm home instead.",
    });
    const withSam = { ...ours, memberIds: ["me"] };
    expect(
      whatsWrong({ ...withSam, memberIds: ["me", "sam"] }, { ...context, trip: withSam }),
    ).toEqual({
      field: "who",
      message: "Who's going can't change once you've left.",
    });
    const coming: Trip = { ...ours, firstDay: "2026-12-22", lastDay: "2026-12-24" };
    const notGoing = { ...coming, memberIds: ["sam"] };
    expect(whatsWrong(notGoing, { ...context, trip: coming, trips: [coming] })).toBeNull();
  });

  it("takes time away of up to 366 days, the API's longest", () => {
    // 1 January 2027 to 1 January 2028, both included, is 366 days
    const year = { firstDay: "2027-01-01", lastDay: "2028-01-01", memberIds: ["me"] };
    expect(whatsWrong(year, context)).toBeNull();
    const longer = { ...year, lastDay: "2028-01-02" };
    expect(whatsWrong(longer, context)).toEqual({
      field: "lastDay",
      message: "Time away can last a year at most.",
    });
  });

  it("says who is away twice, by the first day or, under way, by the last", () => {
    const clash = { firstDay: "2026-12-18", lastDay: "2026-12-24", memberIds: ["me", "sam"] };
    expect(whatsWrong(clash, context)).toEqual({
      field: "firstDay",
      message: "You're already away on some of those days.",
    });
    const later: Trip = {
      id: "t2",
      firstDay: "2026-12-26",
      lastDay: "2026-12-28",
      memberIds: ["sam"],
    };
    const longer = { ...ours, lastDay: "2026-12-27" };
    expect(whatsWrong(longer, { ...context, trip: ours, trips: [ours, later] })).toEqual({
      field: "lastDay",
      message: "Sam is already away on some of those days.",
    });
  });
});
