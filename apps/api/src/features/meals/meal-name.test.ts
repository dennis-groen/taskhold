import { describe, expect, it } from "vitest";

import { mealKey } from "./meal-name.ts";

describe("meal names", () => {
  it("treats names differing only in case, accents and spacing as the same meal", () => {
    expect(mealKey("Lasagne")).toBe(mealKey("lasagne"));
    expect(mealKey("Crème brûlée")).toBe(mealKey("creme  brulee "));
  });

  it("keeps different meals apart", () => {
    expect(mealKey("Pasta pesto")).not.toBe(mealKey("Pasta"));
  });
});
