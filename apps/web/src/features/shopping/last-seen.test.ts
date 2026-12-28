import { describe, expect, it } from "vitest";

import { aislesFor, USUAL_AISLES } from "./aisles.ts";
import { agoInWords, lastSeen, seenInWords } from "./last-seen.ts";

const sam = { id: "sam", name: "Sam Shopper", joinedAt: "2026-11-01T12:00:00Z" };
const noor = { id: "noor", name: "Noor", joinedAt: "2026-11-01T12:10:00Z" };
const now = Temporal.Instant.from("2026-11-01T12:30:00Z");

const ticked = (name: string, by: { id: string; name: string }, at: string) => ({
  name,
  checkedBy: { id: by.id, name: by.name },
  checkedAt: `2026-11-01T${at}Z`,
});
const waiting = (name: string) => ({ name, checkedBy: null, checkedAt: null });

function seen(items: Parameters<typeof lastSeen>[1], aisles = USUAL_AISLES) {
  return lastSeen([sam], items, aisles, now)[0];
}

/** What the line says about a tick at this time */
function agoAt(time: string) {
  const tick = seen([ticked("Milk", sam, time)])?.tick;
  return tick && [agoInWords(tick.minutesAgo), tick.faded];
}

/** What screen readers hear for the line */
function said(items: Parameters<typeof lastSeen>[1]) {
  const shown = seen(items);
  return shown && seenInWords(shown);
}

describe("last seen", () => {
  it("is the aisle of their latest tick, and how long ago", () => {
    const items = [
      ticked("Bananas", sam, "12:20:00"),
      ticked("Milk", sam, "12:28:30"),
      ticked("Bread", noor, "12:29:00"),
      waiting("Rice"),
    ];
    expect(seen(items)).toEqual({
      id: "sam",
      name: "Sam",
      tick: { place: "Dairy & Eggs", isAisle: true, minutesAgo: 1, faded: false },
    });
    // Unticked again: the one before it
    expect(seen([ticked("Bananas", sam, "12:20:00"), waiting("Milk")])?.tick?.place).toBe(
      "Produce",
    );
  });

  it("goes to the aisle the household moved the item to", () => {
    const moved = aislesFor([{ name: "milk", aisle: "Pantry" }], null);
    expect(seen([ticked("Milk", sam, "12:29:00")], moved)?.tick?.place).toBe("Pantry");
  });

  it("is the item itself under Other and on a plain list", () => {
    expect(seen([ticked("Picture hooks", sam, "12:29:00")])?.tick?.place).toBe("Picture hooks");
    const plain = { ...USUAL_AISLES, sorted: false };
    expect(seen([ticked("Milk", sam, "12:29:00")], plain)?.tick?.place).toBe("Milk");
  });

  it("fades after 5 minutes, and is just now for the first, also with a clock that's behind", () => {
    expect(agoAt("12:29:01")).toEqual(["just now", false]);
    expect(agoAt("12:31:00")).toEqual(["just now", false]);
    expect(agoAt("12:25:01")).toEqual(["4 min ago", false]);
    expect(agoAt("12:25:00")).toEqual(["5 min ago", true]);
  });

  it("has no place before they tick something, and leaves out ticks from before they joined", () => {
    expect(seen([])?.tick).toBeNull();
    expect(seen([ticked("Milk", sam, "11:59:00")])?.tick).toBeNull();
  });

  it("reads as a sentence, for an aisle, an item and nothing yet", () => {
    expect(said([ticked("Milk", sam, "12:26:00")])).toBe(
      "Sam was last seen in Dairy & Eggs, 4 min ago",
    );
    expect(said([ticked("Picture hooks", sam, "12:30:00")])).toBe(
      "Sam last ticked Picture hooks, just now",
    );
    expect(said([])).toBe("Sam's out too");
  });

  it("puts the most recent first, and who hasn't ticked anything last", () => {
    const kim = { id: "kim", name: "Kim", joinedAt: "2026-11-01T12:00:00Z" };
    const items = [ticked("Milk", sam, "12:20:00"), ticked("Bread", noor, "12:29:00")];
    const order = lastSeen([kim, sam, noor], items, USUAL_AISLES, now).map((each) => each.name);
    expect(order).toEqual(["Noor", "Sam", "Kim"]);
  });
});
