import { describe, expect, it } from "vitest";

import { buildPurchasePairs } from "./purchase-pairs.ts";

describe("often bought together", () => {
  it("doesn't hold up the API for a household that buys 300 things every day of the year", () => {
    const names = Array.from({ length: 298 }, (_, i) => `item ${i}`);
    const days = Array.from({ length: 365 }, (_, i) => `day ${i}`);
    const tripDays = days.flatMap((day, i) => [
      ...names.map((item) => ({ item, day })),
      // Only ever bought together, one week in seven
      ...(i % 7 === 0 ? ["pasta", "pesto"].map((item) => ({ item, day })) : []),
    ]);
    const shown = new Map([...names, "pasta", "pesto"].map((name) => [name, name.toUpperCase()]));

    const started = performance.now();
    const pairs = buildPurchasePairs(tripDays, shown);

    // About a tenth of a second; counting under a text key per pair took 7 seconds
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(pairs).toEqual(
      new Map([
        ["pasta", ["PESTO"]],
        ["pesto", ["PASTA"]],
      ]),
    );
  });
});
