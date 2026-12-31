import { describe, expect, it } from "vitest";

import { namesOf } from "./shopping-items.ts";

describe("namesOf", () => {
  it("names up to three, then counts the rest", () => {
    expect(namesOf(["Bananas", "Lemons"])).toBe("Bananas, Lemons");
    expect(namesOf(["Bananas", "Lemons", "Oat milk", "Eggs", "Rice"])).toBe(
      "Bananas, Lemons, Oat milk and 2 more",
    );
  });
});
