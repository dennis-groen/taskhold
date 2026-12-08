import { DetailedError } from "@taskhold/api/client";
import { describe, expect, it } from "vitest";

import { addedSince, tripStartFailure } from "./shopping-trip.ts";

const trip = { startedAt: "2026-11-01T12:00:00Z" };
const sam = { id: "sam", name: "Sam" };
const kim = { id: "kim", name: "Kim" };

describe("addedSince", () => {
  it("counts other people's newer items, including those from someone who left", () => {
    const items = [
      { createdAt: "2026-11-01T12:05:00Z", addedBy: kim },
      { createdAt: "2026-11-01T12:06:00Z", addedBy: null },
      { createdAt: "2026-11-01T12:07:00Z", addedBy: sam },
      { createdAt: "2026-11-01T11:59:00Z", addedBy: kim },
    ];
    expect(addedSince(items, trip, "sam")).toBe(2);
  });
});

describe("tripStartFailure", () => {
  // Issue #5: in a shop with no signal, the old message read as if notifying people had failed
  it("says the server couldn't be reached when there's no connection", () => {
    expect(tripStartFailure(new TypeError("Failed to fetch"))).toBe(
      "No connection, so nobody was told. Check your signal and try again.",
    );
  });

  it("says the same while a proxy answers that the API is down", () => {
    expect(tripStartFailure(new DetailedError("Bad Gateway", { statusCode: 502 }))).toBe(
      "No connection, so nobody was told. Check your signal and try again.",
    );
  });

  it("keeps the general message when the API answered", () => {
    expect(tripStartFailure(new DetailedError("Oops", { statusCode: 500 }))).toBe(
      "Couldn't start your trip, so nobody was told. Try again.",
    );
  });
});
