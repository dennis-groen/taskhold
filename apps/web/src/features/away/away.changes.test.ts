// What coming home early shows on the phone before the API answers. The date cases are
// trip-days.test.ts's (the API's rules, shared as @taskhold/api/trip-days); these check only that
// each answer lands on the list as the web app's trips.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { registerChanges, runChange } from "@/lib/offline-changes.ts";

import type { Trip } from "./away.api.ts";
import { awayChanges, type EndTrip, type LeaveTrip } from "./away.changes.ts";
import { tripsQuery } from "./away.queries.ts";

const api = vi.hoisted(() => ({
  createTrip: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateTrip: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  endTrip: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteTrip: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  comeHomeAlone: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  rejoinTrip: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./away.api.ts", () => ({ ...api, fetchTrips: vi.fn() }));
vi.mock("@/lib/feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));

// Tuesday 15 December 2026
const today = "2026-12-15";
const coming: Trip = {
  id: "christmas",
  firstDay: "2026-12-20",
  lastDay: "2027-01-03",
  memberIds: ["me", "sam"],
};
const underWay: Trip = {
  id: "now",
  firstDay: "2026-12-12",
  lastDay: "2026-12-18",
  memberIds: ["me", "sam"],
};
const other: Trip = {
  id: "later",
  firstDay: "2027-02-01",
  lastDay: "2027-02-03",
  memberIds: ["sam"],
};

/** Coming home together on `today` */
const end = (tripId: string): EndTrip => ({ tripId, today });

/** The viewer coming home alone on `today` */
const alone = (tripId: string): LeaveTrip => ({
  tripId,
  today,
  memberId: "me",
  ownTripId: "mine",
});

/** The trips shown once `vars` is applied to `list`, while the API has yet to answer */
async function shown<Vars>(
  change: Parameters<typeof runChange<Vars>>[1],
  vars: Vars,
  list: Trip[],
): Promise<Trip[] | undefined> {
  const queryClient = new QueryClient();
  registerChanges(queryClient, awayChanges);
  queryClient.setQueryData(tripsQuery().queryKey, list);
  void runChange(queryClient, change, vars);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return queryClient.getQueryData(tripsQuery().queryKey);
}

beforeEach(() => {
  vi.resetAllMocks();
  // No answer yet, so what shows is the phone's own prediction
  for (const send of Object.values(api)) send.mockReturnValue(new Promise(() => {}));
});

describe("coming home together", () => {
  it("drops time away that hadn't started", async () => {
    expect(await shown(awayChanges.end, end("christmas"), [coming, other])).toEqual([other]);
  });

  it("ends time away under way yesterday", async () => {
    expect(await shown(awayChanges.end, end("now"), [underWay, other])).toEqual([
      { ...underWay, lastDay: "2026-12-14" },
      other,
    ]);
  });

  it("leaves time away that already ends by yesterday as it is", async () => {
    const ending: Trip = { ...underWay, lastDay: "2026-12-14" };
    expect(await shown(awayChanges.end, end("now"), [ending])).toEqual([ending]);
  });
});

describe("coming home alone", () => {
  it("takes the person off, and makes their days away so far a trip of their own", async () => {
    expect(await shown(awayChanges.comeHomeAlone, alone("now"), [underWay, other])).toEqual([
      { ...underWay, memberIds: ["sam"] },
      { id: "mine", firstDay: "2026-12-12", lastDay: "2026-12-14", memberIds: ["me"] },
      other,
    ]);
  });

  it("only takes the person off time away that hadn't started", async () => {
    expect(await shown(awayChanges.comeHomeAlone, alone("christmas"), [coming])).toEqual([
      { ...coming, memberIds: ["sam"] },
    ]);
  });

  it("changes nothing when they're off it already", async () => {
    const without: Trip = { ...underWay, memberIds: ["sam"] };
    expect(await shown(awayChanges.comeHomeAlone, alone("now"), [without])).toEqual([without]);
  });

  it("ends the time away, as the API does, when they turn out to be the last one on it", async () => {
    const lastOne: Trip = { ...underWay, memberIds: ["me"] };
    expect(await shown(awayChanges.comeHomeAlone, alone("now"), [lastOne])).toEqual([
      { ...lastOne, lastDay: "2026-12-14" },
    ]);
  });
});
