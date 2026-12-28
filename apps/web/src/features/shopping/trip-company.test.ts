import { describe, expect, it } from "vitest";

import type { Shopper, TripView } from "./shopping-trip.ts";
import { companyAt, companyFor } from "./trip-company.ts";

const person = (id: string, name: string): Shopper => ({
  id,
  name,
  joinedAt: "2026-11-01T12:00:00Z",
});
const me = person("me", "Me");
const noor = person("noor", "Noor Out");
const sam = person("sam", "Sam");

function on(others: Shopper[], viewer: Shopper | null = me): TripView {
  return { trip: { id: "trip", startedAt: "2026-11-01T12:00:00Z" }, me: viewer, others };
}

describe("who's on the trip with you", () => {
  const together = companyAt({ trip: on([noor]), ticks: 3 });

  it("says who left, until your next tick", () => {
    // Clearing took your ticks with it
    const gone = companyFor(together, { trip: on([]), ticks: 0 });
    expect(gone).toMatchObject({ leftNote: "Noor left the trip", said: "Noor left the trip" });
    expect(companyFor(gone, { trip: on([]), ticks: 0 })).toBe(gone);
    expect(companyFor(gone, { trip: on([]), ticks: 1 }).leftNote).toBeNull();
  });

  it("says who joined", () => {
    expect(companyFor(together, { trip: on([noor, sam]), ticks: 3 })).toMatchObject({
      leftNote: null,
      said: "Sam joined you",
    });
  });

  it("says nothing about your own coming and going, or from home", () => {
    const home = companyAt({ trip: on([noor], null), ticks: 0 });
    expect(companyFor(home, { trip: on([noor]), ticks: 0 }).said).toBe("");
    expect(companyFor(home, { trip: on([], null), ticks: 0 }).said).toBe("");
    expect(companyFor(together, { trip: on([noor], null), ticks: 3 }).said).toBe("");
  });
});
