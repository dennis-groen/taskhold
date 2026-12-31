import { describe, expect, it } from "vitest";

import { cartAnnouncement, cartPreview, housemateHolds } from "./list-cart.ts";
import type { ShoppingItem } from "./shopping.api.ts";

const sam = { id: "sam", name: "Sam Lee" };
const noor = { id: "noor", name: "Noor Haddad" };

function item(id: string, checkedBy: typeof sam | null = null): ShoppingItem {
  return {
    id,
    name: id,
    quantity: null,
    checked: checkedBy !== null,
    addedBy: null,
    checkedBy,
    checkedAt: checkedBy && "2026-11-01T13:00:00Z",
    createdAt: "2026-11-01T12:00:00Z",
    photoId: null,
  };
}

describe("holding a housemate's ticks", () => {
  const first = housemateHolds(null, [item("milk"), item("eggs", noor)], "sam", false);

  it("holds nothing on a list just opened, whoever ticked what's on it", () => {
    expect([...first.held]).toEqual([]);
  });

  it("holds a housemate's new tick until the wait it joined ends", () => {
    const items = [item("milk", noor), item("eggs", noor)];
    const ticked = housemateHolds(first, items, "sam", false);
    expect([...ticked.held]).toEqual(["milk"]);
    const waiting = housemateHolds(ticked, items, "sam", true);
    expect([...waiting.held]).toEqual(["milk"]);
    expect([...housemateHolds(waiting, items, "sam", false).held]).toEqual([]);
  });

  it("holds nothing for your own tick, an untick or a removal", () => {
    expect([...housemateHolds(first, [item("milk", sam)], "sam", false).held]).toEqual([]);
    expect([...housemateHolds(first, [item("milk"), item("eggs")], "sam", false).held]).toEqual([]);
    expect([...housemateHolds(first, [], "sam", false).held]).toEqual([]);
  });

  it("gives back the same holds when nothing changed, so the page doesn't render again", () => {
    expect(housemateHolds(first, [item("milk"), item("eggs", noor)], "sam", false)).toBe(first);
  });
});

describe("what In cart says went in last", () => {
  it("is a housemate's latest, even when yours came after", () => {
    const cart = [item("eggs", sam), item("milk", noor)];
    expect(cartPreview(cart, "sam", true)).toEqual({ name: "milk", by: "Noor" });
  });

  it("is your own latest off your trip, and nothing of yours on it", () => {
    expect(cartPreview([item("eggs", sam)], "sam", false)).toEqual({ name: "eggs", by: null });
    expect(cartPreview([item("eggs", sam)], "sam", true)).toBeNull();
  });
});

describe("what screen readers hear as the cart changes", () => {
  const milk = item("milk", sam);
  const eggs = item("eggs", sam);

  it("names one thing that moved in, says who when it wasn't you, or counts several", () => {
    expect(cartAnnouncement([], [milk], [milk], "sam")).toBe("milk moved to In cart");
    expect(cartAnnouncement([], [milk], [milk], "noor")).toBe("Sam put milk in the cart");
    expect(cartAnnouncement([], [milk, eggs], [milk, eggs], "sam")).toBe("2 moved to In cart");
  });

  it("says when something goes back on the list, and nothing when it was cleared off", () => {
    expect(cartAnnouncement(["milk"], [], [item("milk")], "sam")).toBe("milk back on the list");
    expect(cartAnnouncement(["milk", "eggs"], [], [], "sam")).toBe("");
  });
});
