import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { keepForOffline, keptForOffline } from "@/lib/offline-cache.ts";

import { openHousehold } from "./household-check.ts";
import type { Household } from "./households.api.ts";

const fetchCurrentHousehold = vi.hoisted(() => vi.fn<() => Promise<Household>>());
vi.mock("./households.api.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./households.api.ts")>()),
  fetchCurrentHousehold,
}));

const home: Household = {
  id: "home",
  name: "Home",
  inviteCode: "ABCD-1234",
  members: [
    {
      id: "sam",
      name: "Sam",
      image: "https://example.com/sam.png",
      role: "owner",
      joinedAt: "2026-01-01T00:00:00Z",
    },
    { id: "alex", name: "Alex", image: null, role: "member", joinedAt: "2026-02-01T00:00:00Z" },
  ],
};

/** Home as an earlier visit saved it on the device: names only, no pictures or invite code */
const savedHome = {
  id: "home",
  name: "Home",
  members: [
    { id: "sam", name: "Sam", image: null },
    { id: "alex", name: "Alex", image: null },
  ],
};

const online = { householdId: "home", offline: false, unconfirmed: false };
const unconfirmed = { householdId: "home", offline: false, unconfirmed: true };
const offline = { householdId: "home", offline: true, unconfirmed: false };

let queryClient: QueryClient;

beforeEach(() => {
  queryClient = new QueryClient();
  fetchCurrentHousehold.mockReset();
});

describe("opening the household online", () => {
  it("opens the whole household from the API and saves its names for next time, never the invite code", async () => {
    fetchCurrentHousehold.mockResolvedValueOnce(home);

    const opened = await openHousehold(queryClient, online);

    expect(opened).toEqual({
      id: "home",
      name: "Home",
      members: [
        { id: "sam", name: "Sam", image: "https://example.com/sam.png" },
        { id: "alex", name: "Alex", image: null },
      ],
      whole: home,
      offline: false,
    });
    expect(keptForOffline(queryClient, "household")).toEqual(savedHome);
    expect(JSON.stringify(keptForOffline(queryClient, "household"))).not.toContain("ABCD-1234");
  });

  it("runs what comes alongside at the same time as asking the API", async () => {
    const answer = { resolve: (_household: Household): void => undefined };
    fetchCurrentHousehold.mockReturnValueOnce(
      new Promise((resolve) => {
        answer.resolve = resolve;
      }),
    );
    const alongside = vi.fn(() => Promise.resolve());

    const opening = openHousehold(queryClient, online, alongside);
    expect(alongside).toHaveBeenCalledOnce();
    answer.resolve(home);

    expect((await opening)?.whole).toEqual(home);
  });

  it("opens even when what comes alongside fails", async () => {
    fetchCurrentHousehold.mockResolvedValueOnce(home);

    const opened = await openHousehold(queryClient, online, () =>
      Promise.reject(new Error("lists failed")),
    );

    expect(opened?.whole).toEqual(home);
  });

  it("asks the API even with a copy saved, when the app is confirmed online", async () => {
    keepForOffline(queryClient, "household", savedHome);
    fetchCurrentHousehold.mockResolvedValueOnce(home);

    const opened = await openHousehold(queryClient, online);

    expect(opened?.whole).toEqual(home);
  });
});

describe("opening the household from the device", () => {
  it("opens the saved copy without waiting for the API while it's asked who is signed in", async () => {
    keepForOffline(queryClient, "household", savedHome);
    const alongside = vi.fn(() => Promise.resolve());

    const opened = await openHousehold(queryClient, unconfirmed, alongside);

    expect(opened).toEqual({ ...savedHome, whole: null, offline: false });
    expect(fetchCurrentHousehold).not.toHaveBeenCalled();
    expect(alongside).not.toHaveBeenCalled();
  });

  it("opens the saved copy offline", async () => {
    keepForOffline(queryClient, "household", savedHome);

    const opened = await openHousehold(queryClient, offline);

    expect(opened).toEqual({ ...savedHome, whole: null, offline: true });
    expect(fetchCurrentHousehold).not.toHaveBeenCalled();
  });

  it("opens nothing offline when no copy is saved", async () => {
    expect(await openHousehold(queryClient, offline)).toBeNull();
    expect(fetchCurrentHousehold).not.toHaveBeenCalled();
  });

  it("opens nothing offline when the copy saved is of another household", async () => {
    // Someone switched households on another device
    keepForOffline(queryClient, "household", { ...savedHome, id: "flat" });

    expect(await openHousehold(queryClient, offline)).toBeNull();
  });

  it("asks the API when the copy saved is of another household", async () => {
    keepForOffline(queryClient, "household", { ...savedHome, id: "flat" });
    fetchCurrentHousehold.mockResolvedValueOnce(home);

    const opened = await openHousehold(queryClient, unconfirmed);

    expect(opened?.whole).toEqual(home);
    expect(keptForOffline(queryClient, "household")).toEqual(savedHome);
  });

  it.each([
    ["not an object", "home"],
    ["no name", { id: "home", members: [] }],
    ["members not a list", { id: "home", name: "Home", members: "Sam" }],
    ["a member without a name", { id: "home", name: "Home", members: [{ id: "sam" }] }],
  ])("treats a saved copy with %s as nothing saved", async (_case, saved) => {
    keepForOffline(queryClient, "household", saved);
    fetchCurrentHousehold.mockResolvedValueOnce(home);

    expect(await openHousehold(queryClient, offline)).toBeNull();
    expect((await openHousehold(queryClient, unconfirmed))?.whole).toEqual(home);
  });
});
