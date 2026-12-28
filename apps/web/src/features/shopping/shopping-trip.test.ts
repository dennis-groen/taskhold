// Going shopping on this device: what a start and an end do to the cached list and what they say.
// The API's side (retries, the push to housemates) is shopping.test.ts's.
import { QueryClient } from "@tanstack/react-query";
import { DetailedError } from "@taskhold/api/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { changeFailed } from "@/lib/feedback.ts";

import type { ShoppingList, ShoppingTrip } from "./shopping.api.ts";
import {
  asksToTell,
  clearHint,
  joinLabel,
  newSinceTrip,
  shoppingWith,
  showsAddedBy,
  timeOut,
  tripAfterClear,
  tripCommands,
  tripOf,
  whoIsOut,
} from "./shopping-trip.ts";
import { listQuery } from "./shopping.queries.ts";

const api = vi.hoisted(() => ({
  startTrip: vi.fn<(listId: string, id: string) => Promise<unknown>>(),
  endTrip: vi.fn<(listId: string) => Promise<void>>(),
}));
vi.mock("./shopping.api.ts", () => ({ ...api, fetchList: vi.fn() }));
vi.mock("@/lib/feedback.ts", () => ({ changeFailed: vi.fn() }));

const trip = { startedAt: "2026-11-01T12:00:00Z" };
const sam = { id: "sam", name: "Sam" };
const kim = { id: "kim", name: "Kim Jansen" };

const out = (person: typeof sam) => ({ ...person, joinedAt: trip.startedAt });

/** A trip these people are on, as the API sends it to the first of them */
function tripBy(shopper: typeof sam, ...others: (typeof sam)[]): ShoppingTrip {
  return {
    id: `trip-${shopper.id}`,
    shopper,
    startedAt: trip.startedAt,
    shoppers: [shopper, ...others].map(out),
  };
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
    expect(newSinceTrip(items, out(sam))).toEqual(new Set(["kims", "gone"]));
  });
});

describe("who's on a list's trip", () => {
  const { id, startedAt } = tripBy(sam);

  it("is nobody on a list saved before trips existed", () => {
    expect(tripOf({}, "sam")).toEqual({ trip: null, me: null, others: [] });
  });

  it("tells the viewer apart from the others", () => {
    const both = { trip: tripBy(sam, kim) };
    expect(tripOf(both, "sam")).toEqual({
      trip: { id, startedAt },
      me: out(sam),
      others: [out(kim)],
    });
    expect(tripOf(both, "noor")).toMatchObject({ me: null, others: [out(sam), out(kim)] });
  });

  it("is the one shopper on a list saved before several people could be out", () => {
    const { shoppers: _shoppers, ...saved } = tripBy(sam);
    expect(tripOf({ trip: saved }, "sam")).toEqual({
      trip: { id, startedAt },
      me: out(sam),
      others: [],
    });
  });

  it("is said in words, by how many there are", () => {
    const noor = { id: "noor", name: "Noor" };
    expect(joinLabel([out(kim), out(noor)])).toBe("Join Kim and Noor");
    expect(joinLabel([out(kim), out(noor), out(sam)])).toBe("Join 3 people");
    expect(whoIsOut([out(kim)])).toBe("Kim's out");
    expect(whoIsOut([out(kim), out(noor)])).toBe("Kim and Noor are out");
    expect(whoIsOut([out(kim), out(noor), out(sam)])).toBe("3 people out");
    expect(shoppingWith({ trip: tripBy(sam, kim) }, "sam")).toBe("You're out shopping with Kim");
    expect(shoppingWith({ trip: tripBy(sam, kim) }, "noor")).toBe("Sam and Kim are out shopping");
    expect(shoppingWith({ trip: null }, "noor")).toBeNull();
  });
});

const hint = (shopping: boolean, allTicked: boolean, others = [out(kim)]) =>
  clearHint({ shopping, allTicked, others });

describe("clearing what's ticked", () => {
  const ticked = { checked: true };
  const waiting = { checked: false };

  it("ends the trip for everyone only when everything is ticked", () => {
    const both = tripBy(sam, kim);
    expect(tripAfterClear({ trip: both, items: [ticked, ticked] }, "sam")).toBeNull();
    expect(tripAfterClear({ trip: both, items: [ticked, waiting] }, "sam")).toMatchObject({
      shopper: kim,
      shoppers: [out(kim)],
    });
    expect(tripAfterClear({ trip: tripBy(sam), items: [ticked, waiting] }, "sam")).toBeNull();
    // Saved by an app from before several people could be out
    const { shoppers: _shoppers, ...saved } = tripBy(sam);
    expect(tripAfterClear({ trip: saved, items: [ticked, waiting] }, "sam")).toBeNull();
    // Someone at home clearing ends nothing
    expect(tripAfterClear({ trip: both, items: [ticked] }, "noor")).toEqual(both);
  });

  it("says beforehand what it does to the trip", () => {
    expect(hint(false, true)).toBe("Clears them for everyone");
    expect(hint(true, true, [])).toBe("Clears them for everyone and ends your trip");
    expect(hint(true, true)).toBe("Clears them for everyone and ends the trip for you both");
    expect(hint(true, false)).toBe(
      "Clears them for everyone and takes you off the trip. Kim's still out",
    );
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
  it("puts the viewer's trip on the list", async () => {
    const queryClient = appClient();
    api.startTrip.mockResolvedValue(tripBy(sam));

    await tripCommands(queryClient, "list", sam).start();

    expect(api.startTrip).toHaveBeenCalledWith("list", expect.any(String));
    expect(shownTrip(queryClient)).toEqual(tripBy(sam));
    expect(changeFailed).not.toHaveBeenCalled();
  });

  it("says joining failed, not that nobody was told, when someone is already out", async () => {
    const err = new TypeError("Failed to fetch");
    api.startTrip.mockRejectedValue(err);

    await tripCommands(appClient(tripBy(kim)), "list", sam).start();

    expect(changeFailed).toHaveBeenCalledWith(
      err,
      "No connection, so you haven't joined. Check your signal and try again.",
    );
  });

  // Issue #5: in a shop with no signal, the old message read as if notifying people had failed
  it("says there's no connection when the server couldn't be reached", async () => {
    const queryClient = appClient();
    const err = new TypeError("Failed to fetch");
    api.startTrip.mockRejectedValue(err);

    await expect(tripCommands(queryClient, "list", sam).start()).resolves.toBe(false);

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

    await expect(tripCommands(appClient(), "list", sam).start()).resolves.toBe(false);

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

  it("leaves the others out", async () => {
    const queryClient = appClient(tripBy(sam, kim));
    api.endTrip.mockResolvedValue();

    await tripCommands(queryClient, "list", sam).end();

    expect(shownTrip(queryClient)).toMatchObject({ shopper: kim, shoppers: [out(kim)] });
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

  it("says you're still on the trip when the server couldn't be reached", async () => {
    const err = new TypeError("Failed to fetch");
    api.endTrip.mockRejectedValue(err);

    const client = appClient(tripBy(sam));
    await tripCommands(client, "list", sam).end();

    expect(client.getQueryData(listQuery("list").queryKey)?.trip?.shoppers).toEqual([
      expect.objectContaining({ id: sam.id }),
    ]);
    expect(changeFailed).toHaveBeenCalledWith(
      err,
      "No connection, so you're still on the trip. Check your signal and try again.",
    );
  });
});

describe("who added it, on a row", () => {
  it("shows, except on your own trip, where only what's New keeps it", () => {
    expect(showsAddedBy({ onMyTrip: false, isNew: false })).toBe(true);
    expect(showsAddedBy({ onMyTrip: true, isNew: false })).toBe(false);
    expect(showsAddedBy({ onMyTrip: true, isNew: true })).toBe(true);
  });
});

const at = (time: string) => timeOut(out(kim), Temporal.Instant.from(time));

describe("how long a housemate has been out", () => {
  it("counts whole minutes, and says they just left before the first", () => {
    expect(at("2026-11-01T12:00:59Z")).toEqual({ spoken: "left just now", short: "just left" });
    expect(at("2026-11-01T12:12:30Z")).toEqual({ spoken: "left 12 min ago", short: "12 min" });
    expect(at("2026-11-01T13:15:00Z").short).toBe("75 min");
  });
});
