// What each thing a person does to time away sends and says, with a real QueryClient.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import { awayCommands } from "./away-commands.ts";
import type { Trip } from "./away.api.ts";
import { awayChanges } from "./away.changes.ts";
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
const christmas: Trip = {
  id: "christmas",
  firstDay: "2026-12-20",
  lastDay: "2027-01-03",
  memberIds: ["me", "sam"],
};
const underWay: Trip = { ...christmas, id: "now", firstDay: "2026-12-12", lastDay: "2026-12-18" };

function appClient(trips: Trip[] = [christmas]) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, awayChanges);
  queryClient.setQueryData(tripsQuery().queryKey, trips);
  return queryClient;
}

const trips = (queryClient: QueryClient) => queryClient.getQueryData(tripsQuery().queryKey);

/** Lets the change's send and what follows it run */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Runs the Undo of the last toast */
function undoLast() {
  const onUndo = vi.mocked(offerUndo).mock.lastCall?.[1];
  if (!onUndo) throw new Error("No Undo offered");
  onUndo();
}

beforeEach(() => {
  vi.resetAllMocks();
  for (const send of Object.values(api)) send.mockResolvedValue({});
});

describe("planning time away", () => {
  it("shows it straight away, soonest first, and sends it with the app's own id", async () => {
    const queryClient = appClient();
    awayCommands(queryClient).plan({
      firstDay: "2026-12-16",
      lastDay: "2026-12-17",
      memberIds: ["me"],
    });

    expect(trips(queryClient)).toMatchObject([
      { firstDay: "2026-12-16", lastDay: "2026-12-17", memberIds: ["me"] },
      christmas,
    ]);
    await settled();
    const [sent] = api.createTrip.mock.lastCall ?? [];
    expect(sent).toMatchObject({ firstDay: "2026-12-16", memberIds: ["me"] });
    expect(sent).toHaveProperty("id", trips(queryClient)?.[0]?.id);
  });
});

describe("after any change to time away", () => {
  it("refetches the chores once it's saved: which are held is the API's to say", async () => {
    const queryClient = appClient();
    queryClient.setQueryData(["chores", "list"], []);
    awayCommands(queryClient).cancel("christmas");
    expect(queryClient.getQueryState(["chores", "list"])?.isInvalidated).toBe(false);
    await settled();
    expect(queryClient.getQueryState(["chores", "list"])?.isInvalidated).toBe(true);
  });

  it("refetches the chores after an Undo of coming home too", async () => {
    const queryClient = appClient([underWay]);
    awayCommands(queryClient).comeHome("now", today);
    await settled();
    queryClient.setQueryData(["chores", "list"], []);

    undoLast();
    await settled();
    expect(api.updateTrip).toHaveBeenCalled();
    expect(queryClient.getQueryState(["chores", "list"])?.isInvalidated).toBe(true);
  });

  it("is declared by every change to time away, so Undo and a restart refetch them too", () => {
    for (const change of Object.values(awayChanges)) {
      const queryClient = appClient();
      queryClient.setQueryData(["chores", "list"], []);
      change.options(queryClient).onSettled();
      expect(queryClient.getQueryState(["chores", "list"])?.isInvalidated, change.key[2]).toBe(
        true,
      );
    }
  });
});

describe("changing time away", () => {
  it("sends only what changed, and nothing when nothing did", async () => {
    const queryClient = appClient();
    const commands = awayCommands(queryClient);
    commands.change("christmas", { ...christmas, lastDay: "2027-01-05" });
    await settled();
    expect(api.updateTrip).toHaveBeenLastCalledWith("christmas", { lastDay: "2027-01-05" });
    expect(trips(queryClient)).toMatchObject([{ lastDay: "2027-01-05" }]);

    api.updateTrip.mockClear();
    commands.change("christmas", { ...christmas, lastDay: "2027-01-05" });
    await settled();
    expect(api.updateTrip).not.toHaveBeenCalled();
  });

  it("sends who's going as a set, whatever order they were picked in", async () => {
    const queryClient = appClient();
    awayCommands(queryClient).change("christmas", { ...christmas, memberIds: ["sam", "me"] });
    await settled();
    expect(api.updateTrip).not.toHaveBeenCalled();
  });
});

describe("coming home early", () => {
  it("makes today the first day home, with Undo", async () => {
    const queryClient = appClient([underWay]);
    awayCommands(queryClient).comeHome("now", today);

    expect(trips(queryClient)).toMatchObject([{ id: "now", lastDay: "2026-12-14" }]);
    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Welcome back");
    await settled();
    expect(api.endTrip).toHaveBeenLastCalledWith("now", today);

    undoLast();
    await settled();
    expect(trips(queryClient)).toMatchObject([{ id: "now", lastDay: "2026-12-18" }]);
    expect(api.updateTrip).toHaveBeenLastCalledWith("now", { lastDay: "2026-12-18" });
  });
});

describe("coming home early alone", () => {
  it("takes the person off; their days so far become their own trip, with Undo", async () => {
    const queryClient = appClient([underWay]);
    awayCommands(queryClient).comeHomeAlone("now", today, "me");

    const own = trips(queryClient)?.find((trip) => trip.id !== "now");
    expect(trips(queryClient)).toEqual([
      { ...underWay, memberIds: ["sam"] },
      { id: own?.id, firstDay: "2026-12-12", lastDay: "2026-12-14", memberIds: ["me"] },
    ]);
    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Welcome back");
    await settled();
    expect(api.comeHomeAlone).toHaveBeenLastCalledWith("now", today, own?.id);

    undoLast();
    await settled();
    expect(trips(queryClient)).toEqual([{ ...underWay, memberIds: ["sam", "me"] }]);
    expect(api.rejoinTrip).toHaveBeenLastCalledWith("now", own?.id);
  });
});

describe("cancelling time away", () => {
  it("takes it off straight away, and Undo sets it again as it was", async () => {
    const queryClient = appClient();
    awayCommands(queryClient).cancel("christmas");

    expect(trips(queryClient)).toEqual([]);
    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("Time away called off");
    await settled();
    expect(api.deleteTrip).toHaveBeenLastCalledWith("christmas");

    undoLast();
    await settled();
    expect(trips(queryClient)).toEqual([christmas]);
    expect(api.createTrip).toHaveBeenLastCalledWith(christmas);
  });
});
