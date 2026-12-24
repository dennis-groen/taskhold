// Going shopping on this device: what a start and an end do to the cached list and what they say.
// The API's side (retries, the push to housemates) is shopping.test.ts's.
import { QueryClient } from "@tanstack/react-query";
import { DetailedError } from "@taskhold/api/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { changeFailed, inform } from "@/lib/feedback.ts";

import type { ShoppingList, ShoppingTrip } from "./shopping.api.ts";
import {
  asksToTell,
  newSinceTrip,
  showsAddedBy,
  timeOut,
  tripCommands,
  tripOf,
} from "./shopping-trip.ts";
import { listQuery } from "./shopping.queries.ts";

const api = vi.hoisted(() => ({
  startTrip: vi.fn<(listId: string, id: string) => Promise<unknown>>(),
  endTrip: vi.fn<(listId: string) => Promise<void>>(),
}));
vi.mock("./shopping.api.ts", () => ({ ...api, fetchList: vi.fn() }));
vi.mock("@/lib/feedback.ts", () => ({ changeFailed: vi.fn(), inform: vi.fn() }));

const trip = { startedAt: "2026-11-01T12:00:00Z" };
const sam = { id: "sam", name: "Sam" };
const kim = { id: "kim", name: "Kim Jansen" };

function tripBy(shopper: typeof sam): ShoppingTrip {
  return { id: `trip-${shopper.id}`, shopper, startedAt: "2026-11-01T12:00:00Z" };
}

function appClient(current: ShoppingTrip | null = null) {
  const queryClient = new QueryClient();
  const list: ShoppingList = {
    id: "list",
    name: "Groceries",
    items: [],
    trip: current,
    aisleOrder: null,
    sortByAisle: null,
  };
  queryClient.setQueryData(listQuery("list").queryKey, list);
  return queryClient;
}

function shownTrip(queryClient: QueryClient) {
  return queryClient.getQueryData(listQuery("list").queryKey)?.trip;
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("newSinceTrip", () => {
  it("marks other people's newer items still to get, including those from someone who left", () => {
    const item = (id: string, createdAt: string, addedBy: typeof sam | null, checked = false) => ({
      id,
      createdAt,
      addedBy,
      checked,
    });
    const items = [
      item("kims", "2026-11-01T12:05:00Z", kim),
      item("gone", "2026-11-01T12:06:00Z", null),
      item("mine", "2026-11-01T12:07:00Z", sam),
      item("before", "2026-11-01T11:59:00Z", kim),
      item("ticked", "2026-11-01T12:08:00Z", kim, true),
    ];
    expect(newSinceTrip(items, trip, "sam")).toEqual(new Set(["kims", "gone"]));
  });
});

describe("tripOf", () => {
  it("reads a list saved before trips existed as no trip", () => {
    expect(tripOf({}, "sam")).toEqual({ trip: null, mine: false });
  });

  it("is mine only when the viewer is the shopper", () => {
    expect(tripOf({ trip: tripBy(sam) }, "sam")).toEqual({ trip: tripBy(sam), mine: true });
    expect(tripOf({ trip: tripBy(kim) }, "sam")).toEqual({ trip: tripBy(kim), mine: false });
  });
});

describe("asking whether you're out shopping", () => {
  const now = Temporal.Instant.from("2026-11-01T12:00:00Z");
  const tickedBy = (who: typeof sam, minutesAgo: number) => ({
    checkedBy: who,
    checkedAt: now.subtract({ minutes: minutesAgo }).toString(),
  });
  const asked = {
    items: [{ checkedBy: null, checkedAt: null }, tickedBy(sam, 2)],
    viewerId: sam.id,
    now,
    online: true,
    hasHousemates: true,
    lastTrip: null,
  };

  it("asks once the viewer has just ticked something", () => {
    expect(asksToTell(asked)).toBe(true);
  });

  it("doesn't ask for a housemate's tick or one from a while ago", () => {
    expect(asksToTell({ ...asked, items: [tickedBy(kim, 2)] })).toBe(false);
    expect(asksToTell({ ...asked, items: [tickedBy(sam, 20)] })).toBe(false);
  });

  it("doesn't ask offline or with nobody to tell", () => {
    expect(asksToTell({ ...asked, online: false })).toBe(false);
    expect(asksToTell({ ...asked, hasHousemates: false })).toBe(false);
  });

  it("stays quiet for two hours after a trip on this device", () => {
    expect(asksToTell({ ...asked, lastTrip: now.subtract({ minutes: 90 }) })).toBe(false);
    expect(asksToTell({ ...asked, lastTrip: now.subtract({ hours: 3 }) })).toBe(true);
  });
});

describe("starting a trip", () => {
  it("puts the viewer's trip on the list without a notice", async () => {
    const queryClient = appClient();
    api.startTrip.mockResolvedValue(tripBy(sam));

    await tripCommands(queryClient, "list", sam).start();

    expect(api.startTrip).toHaveBeenCalledWith("list", expect.any(String));
    expect(shownTrip(queryClient)).toEqual(tripBy(sam));
    expect(inform).not.toHaveBeenCalled();
    expect(changeFailed).not.toHaveBeenCalled();
  });

  it("shows someone else's trip and says they were out first", async () => {
    const queryClient = appClient();
    api.startTrip.mockResolvedValue(tripBy(kim));

    await tripCommands(queryClient, "list", sam).start();

    expect(shownTrip(queryClient)).toEqual(tripBy(kim));
    expect(inform).toHaveBeenCalledWith(
      "Kim is already out shopping",
      "They'll tick things off as they go.",
    );
  });

  // Issue #5: in a shop with no signal, the old message read as if notifying people had failed
  it("says there's no connection when the server couldn't be reached", async () => {
    const queryClient = appClient();
    const err = new TypeError("Failed to fetch");
    api.startTrip.mockRejectedValue(err);

    await expect(tripCommands(queryClient, "list", sam).start()).resolves.toBeUndefined();

    expect(shownTrip(queryClient)).toBeNull();
    expect(changeFailed).toHaveBeenCalledWith(
      err,
      "No connection, so nobody was told. Check your signal and try again.",
    );
  });

  it("says the same while a proxy answers that the API is down", async () => {
    const err = new DetailedError("Bad Gateway", { statusCode: 502 });
    api.startTrip.mockRejectedValue(err);

    await tripCommands(appClient(), "list", sam).start();

    expect(changeFailed).toHaveBeenCalledWith(
      err,
      "No connection, so nobody was told. Check your signal and try again.",
    );
  });

  it("keeps the general message when the API answered with an error", async () => {
    const queryClient = appClient();
    const err = new DetailedError("Oops", { statusCode: 500 });
    api.startTrip.mockRejectedValue(err);

    await tripCommands(queryClient, "list", sam).start();

    expect(shownTrip(queryClient)).toBeNull();
    expect(changeFailed).toHaveBeenCalledWith(
      err,
      "Couldn't start your trip, so nobody was told. Try again.",
    );
  });

  it("still ends in the notice when making the trip's id throws", async () => {
    const err = new Error("no crypto");
    vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
      throw err;
    });

    await expect(tripCommands(appClient(), "list", sam).start()).resolves.toBeUndefined();

    expect(api.startTrip).not.toHaveBeenCalled();
    expect(changeFailed).toHaveBeenCalledWith(
      err,
      "Couldn't start your trip, so nobody was told. Try again.",
    );
  });

  it("leaves a list that isn't cached alone", async () => {
    const queryClient = new QueryClient();
    api.startTrip.mockResolvedValue(tripBy(sam));

    await tripCommands(queryClient, "list", sam).start();

    expect(queryClient.getQueryData(listQuery("list").queryKey)).toBeUndefined();
  });
});

describe("ending a trip", () => {
  it("clears the trip before the API answers", async () => {
    const queryClient = appClient(tripBy(sam));
    const answer: { resolve?: () => void } = {};
    api.endTrip.mockReturnValue(new Promise<void>((resolve) => (answer.resolve = resolve)));

    const ending = tripCommands(queryClient, "list", sam).end();

    expect(shownTrip(queryClient)).toBeNull();
    expect(api.endTrip).toHaveBeenCalledWith("list");
    answer.resolve?.();
    await ending;
    expect(shownTrip(queryClient)).toBeNull();
    expect(changeFailed).not.toHaveBeenCalled();
  });

  it("refetches the list and says so when the end fails", async () => {
    const queryClient = appClient(tripBy(sam));
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const err = new DetailedError("Oops", { statusCode: 500 });
    api.endTrip.mockRejectedValue(err);

    await expect(tripCommands(queryClient, "list", sam).end()).resolves.toBeUndefined();

    expect(invalidate).toHaveBeenCalledWith({ queryKey: listQuery("list").queryKey });
    expect(changeFailed).toHaveBeenCalledWith(err, "Couldn't end your trip. Try again.");
  });
});

describe("who added it, on a row", () => {
  it("shows, except on your own trip, where only what's New keeps it", () => {
    expect(showsAddedBy({ onMyTrip: false, isNew: false })).toBe(true);
    expect(showsAddedBy({ onMyTrip: true, isNew: false })).toBe(false);
    expect(showsAddedBy({ onMyTrip: true, isNew: true })).toBe(true);
  });
});

const at = (time: string) => timeOut(trip, Temporal.Instant.from(time));

describe("how long a housemate has been out", () => {
  it("counts whole minutes, and says they just left before the first", () => {
    expect(at("2026-11-01T12:00:59Z")).toEqual({ spoken: "left just now", short: "just left" });
    expect(at("2026-11-01T12:12:30Z")).toEqual({ spoken: "left 12 min ago", short: "12 min" });
    expect(at("2026-11-01T13:15:00Z").short).toBe("75 min");
  });
});
