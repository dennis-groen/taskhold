import { describe, expect, it } from "vitest";

import { USUAL_AISLES, type Aisles } from "./aisles.ts";
import {
  finishedWords,
  finishFor,
  launchpadFor,
  listBoard,
  listCanvas,
  waitingByAisle,
} from "./list-board.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";

const sam = { id: "sam", name: "Sam" };
const kim = { id: "kim", name: "Kim Jansen" };
const PLAIN: Aisles = { ...USUAL_AISLES, sorted: false };
const NOTHING_SETTLING: ReadonlySet<string> = new Set();

function item(
  id: string,
  fields: Partial<ShoppingItem> & { checkedAt?: string | null } = {},
): ShoppingItem {
  const checkedAt = fields.checkedAt ?? null;
  return {
    id,
    name: id,
    quantity: null,
    checked: checkedAt !== null,
    addedBy: null,
    checkedBy: null,
    createdAt: "2026-11-01T12:00:00Z",
    photoId: null,
    ...fields,
    checkedAt,
  };
}

function list(items: ShoppingItem[], trip: ShoppingList["trip"] = null): ShoppingList {
  return { id: "list", name: "Groceries", items, trip, aisleOrder: null, sortByAisle: null };
}

function board(
  shown: ShoppingList,
  {
    aisles = USUAL_AISLES,
    settling = NOTHING_SETTLING,
    heldInCart,
    viewerId = "sam",
  }: {
    aisles?: Aisles;
    settling?: ReadonlySet<string>;
    heldInCart?: ReadonlyMap<string, string>;
    viewerId?: string;
  } = {},
) {
  return listBoard(shown, { aisles, settling, heldInCart, viewerId });
}

const ids = (items: ShoppingItem[]) => items.map((entry) => entry.id);

describe("a list's aisles and cart", () => {
  it("put what's left A to Z and the cart latest first, comparing times rather than text", () => {
    // "…13:00:00Z" sorts after "…13:00:00.5Z" as text, but is earlier
    const { sections, cart } = board(
      list([
        item("milk", { createdAt: "2026-11-01T13:00:00Z" }),
        item("Bread", { createdAt: "2026-11-01T13:00:00.5Z" }),
        item("eggs"),
        item("checked-first", { checkedAt: "2026-11-01T13:00:00.25Z" }),
        item("checked-last", { checkedAt: "2026-11-01T13:00:01Z" }),
      ]),
      { aisles: PLAIN },
    );
    expect(sections.map((section) => ids(section.items))).toEqual([["Bread", "eggs", "milk"]]);
    expect(ids(cart)).toEqual(["checked-last", "checked-first"]);
  });

  it("keep items ticked off just now in their place among the open ones", () => {
    const { sections, cart } = board(
      list([
        item("bread"),
        item("milk", { checkedAt: "2026-11-01T13:05:00Z" }),
        item("eggs"),
        item("apples", { checkedAt: "2026-11-01T13:04:00Z" }),
      ]),
      { aisles: PLAIN, settling: new Set(["milk"]) },
    );
    expect(ids(sections[0]?.items)).toEqual(["bread", "eggs", "milk"]);
    expect(ids(cart)).toEqual(["apples"]);
  });

  it("leave out an aisle once everything in it has settled in the cart", () => {
    const items = [item("Milk"), item("Apples", { checkedAt: "2026-11-01T13:05:00Z" })];
    const aislesOf = (settling: ReadonlySet<string>) =>
      board(list(items), { settling }).sections.map((section) => [section.category, section.left]);
    expect(aislesOf(new Set(["Apples"]))).toEqual([
      ["Produce", 0],
      ["Dairy & Eggs", 1],
    ]);
    // The last aisle keeps its label, so its rows don't jump as the one above goes
    expect(aislesOf(NOTHING_SETTLING)).toEqual([["Dairy & Eggs", 1]]);
  });

  it("keep an untick made in the cart there, in its place, while it settles", () => {
    const { sections, cart } = board(
      list([
        item("milk"),
        // Added long ago, so by when it was added it would sink to the bottom
        item("bananas", { createdAt: "2026-10-01T12:00:00Z" }),
        item("eggs", { checkedAt: "2026-11-01T13:04:00Z" }),
      ]),
      {
        aisles: PLAIN,
        settling: new Set(["bananas"]),
        heldInCart: new Map([["bananas", "2026-11-01T13:05:00Z"]]),
      },
    );
    expect(ids(sections[0]?.items)).toEqual(["milk"]);
    expect(ids(cart)).toEqual(["bananas", "eggs"]);
  });

  it("have no label when everything on the list is in one aisle", () => {
    const shown = board(list([item("Milk"), item("Cheese")]));
    expect(shown.sections.map((section) => section.category)).toEqual([null]);
    expect(shown.inAisles).toBe(false);
  });

  it("offer Sort aisles only while there are things to get in more than one", () => {
    const apples = item("Apples", { checkedAt: "2026-11-01T13:05:00Z" });
    expect(board(list([item("Milk"), item("Apples")])).inAisles).toBe(true);
    expect(board(list([item("Milk"), apples])).inAisles).toBe(false);
  });

  it("sort a list with aisles into them, in walking order, leaving empty aisles out", () => {
    const shown = board(list([item("Milk"), item("Apples"), item("Outlet cover")]));
    expect(shown.sections.map((section) => section.category)).toEqual([
      "Produce",
      "Dairy & Eggs",
      "Other",
    ]);
    expect(shown.inAisles).toBe(true);
  });

  it("have no labels on a plain list, with no Sort aisles link", () => {
    const shown = board(list([item("Milk"), item("Apples")]), { aisles: PLAIN });
    expect(shown.sections.map((section) => [section.category, ids(section.items)])).toEqual([
      [null, ["Apples", "Milk"]],
    ]);
    expect(shown.inAisles).toBe(false);
  });

  it("are nothing at all on an empty list, with no Sort aisles link", () => {
    const shown = board(list([]));
    expect(shown.sections).toEqual([]);
    expect(shown.inAisles).toBe(false);
  });
});

describe("what's left and what's ticked", () => {
  it("doesn't count a tick still settling as left, but does count it as ticked", () => {
    const shown = board(
      list([
        item("Milk"),
        item("Cheese", { checkedAt: "2026-11-01T13:05:00Z" }),
        item("Yoghurt", { checkedAt: "2026-11-01T13:04:00Z" }),
        item("Apples"),
      ]),
      { settling: new Set(["Cheese"]) },
    );
    expect(shown.sections.map((section) => [section.category, section.left])).toEqual([
      ["Produce", 1],
      ["Dairy & Eggs", 1],
    ]);
    expect(shown.left).toBe(2);
    expect(ids(shown.ticked)).toEqual(["Cheese", "Yoghurt"]);
    expect(shown.allTicked).toBe(false);
  });

  it("counts a settling tick on a plain list the same way", () => {
    const shown = board(
      list([item("Milk"), item("Cheese", { checkedAt: "2026-11-01T13:05:00Z" })]),
      {
        aisles: PLAIN,
        settling: new Set(["Cheese"]),
      },
    );
    expect(shown.sections[0]?.left).toBe(1);
    expect(ids(shown.sections[0]?.items)).toEqual(["Cheese", "Milk"]);
  });

  it("is all ticked only when the list has items and none are left", () => {
    expect(board(list([])).allTicked).toBe(false);
    expect(board(list([item("Milk", { checkedAt: "2026-11-01T13:05:00Z" })])).allTicked).toBe(true);
  });
});

describe("a trip", () => {
  const trip = (shopper: typeof sam) => ({
    id: `trip-${shopper.id}`,
    shopper,
    startedAt: "2026-11-01T12:00:00Z",
    shoppers: [{ ...shopper, joinedAt: "2026-11-01T12:00:00Z" }],
  });
  const items = [
    item("kims", { createdAt: "2026-11-01T12:05:00Z", addedBy: kim }),
    item("mine", { createdAt: "2026-11-01T12:06:00Z", addedBy: sam }),
    item("before", { createdAt: "2026-11-01T11:59:00Z", addedBy: kim }),
    item("ticked", {
      createdAt: "2026-11-01T12:07:00Z",
      addedBy: kim,
      checkedAt: "2026-11-01T12:08:00Z",
    }),
  ];

  it("marks nothing New when nobody is out shopping", () => {
    const shown = board(list(items));
    expect(shown.shopping).toBe(false);
    expect(shown.newIds.size).toBe(0);
  });

  it("marks nothing New when someone else is on the trip", () => {
    const shown = board(list(items, trip(kim)));
    expect(shown.shopping).toBe(false);
    expect(shown.newIds.size).toBe(0);
    expect(shown.trip.others).toMatchObject([kim]);
  });

  it("marks housemates' additions still to get since you left, on your own trip", () => {
    const shown = board(list(items, trip(sam)));
    expect(shown.shopping).toBe(true);
    expect(shown.trip.others).toEqual([]);
    expect([...shown.newIds]).toEqual(["kims"]);
  });

  it("finishes with Clear ticked only on your own trip with everything ticked", () => {
    const done = [item("Milk", { checkedAt: "2026-11-01T13:05:00Z" })];
    const notDone = [...done, item("Bread")];
    expect(board(list(done, trip(sam))).clearFinishesTrip).toBe(true);
    expect(board(list(notDone, trip(sam))).clearFinishesTrip).toBe(false);
    expect(board(list(done, trip(kim))).clearFinishesTrip).toBe(false);
    expect(board(list(done)).clearFinishesTrip).toBe(false);
  });
});

describe("the canvas besides the cards", () => {
  const empty = { itemCount: 0 };
  const shown = { finished: false, historyCount: 4, launchpadOpen: true };

  it("congratulates after Clear ticked, without the launchpad", () => {
    expect(listCanvas(empty, { ...shown, finished: true })).toEqual({
      launchpad: false,
      empty: "finished",
    });
  });

  it("asks for the first item when there's nothing to buy again", () => {
    expect(listCanvas(empty, { ...shown, historyCount: 0 })).toEqual({
      launchpad: false,
      empty: "first-item",
    });
  });

  it("shows the launchpad alone on an empty list with Buy again history", () => {
    expect(listCanvas(empty, shown)).toEqual({ launchpad: true, empty: null });
  });

  it("shows no empty state once the list has items, and the launchpad only while open", () => {
    expect(listCanvas({ itemCount: 2 }, shown)).toEqual({ launchpad: true, empty: null });
    expect(listCanvas({ itemCount: 2 }, { ...shown, launchpadOpen: false })).toEqual({
      launchpad: false,
      empty: null,
    });
  });
});

describe("other lists' regulars on the launchpad", () => {
  it("step aside once the list has things of its own, but stay while some are picked", () => {
    const offered = { finished: false, historyCount: 4, launchpadOpen: true };
    const unused = { ...offered, borrowedUnused: true };
    expect(listCanvas({ itemCount: 0 }, unused).launchpad).toBe(true);
    expect(listCanvas({ itemCount: 1 }, unused).launchpad).toBe(false);
    expect(listCanvas({ itemCount: 1 }, { ...offered, borrowedUnused: false }).launchpad).toBe(
      true,
    );
  });
});

/** What the launchpad sees on a render */
function on(itemCount: number, finished = false, listId = "list") {
  return { listId, itemCount, finished };
}

describe("the launchpad", () => {
  it("opens on an empty list and stays open as items are added", () => {
    const first = launchpadFor(null, on(0));
    expect(first).toEqual({ listId: "list", open: true });
    expect(launchpadFor(first, on(1))).toEqual({ listId: "list", open: true });
  });

  it("starts closed on a list with items", () => {
    expect(launchpadFor(null, on(3))).toEqual({ listId: "list", open: false });
  });

  it("stays closed after a dismiss while items remain", () => {
    const dismissed = { listId: "list", open: false };
    expect(launchpadFor(dismissed, on(2))).toEqual(dismissed);
  });

  it("reopens when the list empties, but not after Clear ticked", () => {
    const dismissed = { listId: "list", open: false };
    expect(launchpadFor(dismissed, on(0))).toEqual({ listId: "list", open: true });
    expect(launchpadFor(dismissed, on(0, true))).toEqual(dismissed);
  });

  it("starts afresh on another list", () => {
    const open = { listId: "list", open: true };
    expect(launchpadFor(open, on(3, false, "other"))).toEqual({ listId: "other", open: false });
    expect(launchpadFor({ listId: "list", open: false }, on(0, true, "other"))).toEqual({
      listId: "other",
      open: true,
    });
  });

  it("gives back the same state when nothing changes, so the page doesn't render again", () => {
    const open = { listId: "list", open: true };
    expect(launchpadFor(open, on(2))).toBe(open);
  });
});

describe("waitingByAisle", () => {
  it("counts only the items still to get, per aisle", () => {
    const waiting = waitingByAisle(
      [
        item("Milk"),
        item("Cheese"),
        item("Yoghurt", { checkedAt: "2026-11-01T13:04:00Z" }),
        item("Apples"),
      ],
      USUAL_AISLES.of,
    );
    expect(Object.fromEntries(waiting)).toEqual({ "Dairy & Eggs": 2, Produce: 1 });
  });
});

describe("whether the shopping is done", () => {
  const joinedAt = "2026-11-01T12:00:00Z";
  const nobody = { trip: null, me: null, others: [] };
  const together = {
    trip: { id: "trip", startedAt: joinedAt },
    me: { ...sam, joinedAt },
    others: [{ ...kim, joinedAt }],
  };
  const out = { trip: together, finished: null, company: null };

  it("is when the trip you're on with someone is over and the list is empty", () => {
    const done = finishFor(out, { trip: nobody, itemCount: 0 });
    expect(done).toMatchObject({ finished: "together", company: "Kim" });
  });

  it("names everyone you were out with", () => {
    const noor = { id: "noor", name: "Noor", joinedAt };
    const three = { ...out, trip: { ...together, others: [...together.others, noor] } };
    const done = finishFor(three, { trip: nobody, itemCount: 0 });
    expect(finishedWords(done)).toBe("Your trip with Kim and Noor is done. Nice one.");
    expect(finishedWords({ finished: "here", company: null })).toBe("Shopping done. Nice one.");
  });

  it("stays yours when you finished it here", () => {
    const here = { ...out, finished: "here" as const };
    expect(finishFor(here, { trip: nobody, itemCount: 0 }).finished).toBe("here");
  });

  it("starts afresh with your next trip, or once there's something to get again", () => {
    const here = { trip: nobody, finished: "here" as const, company: null };
    expect(finishFor(here, { trip: together, itemCount: 3 }).finished).toBeNull();
    const done = { trip: nobody, finished: "together" as const, company: "Kim" };
    expect(finishFor(done, { trip: nobody, itemCount: 1 })).toMatchObject({
      finished: null,
      company: null,
    });
  });

  it("isn't when you leave, or someone at home clears the list", () => {
    const left = { ...together, me: null };
    expect(finishFor(out, { trip: left, itemCount: 0 }).finished).toBeNull();
    expect(finishFor(out, { trip: nobody, itemCount: 2 }).finished).toBeNull();
    expect(finishFor(out, { trip: together, itemCount: 0 })).toBe(out);
  });
});
