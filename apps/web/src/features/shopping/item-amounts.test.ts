import { describe, expect, it } from "vitest";

import { addAmounts, fitAmount, coversAmount } from "./item-amounts.ts";

describe("adding up the amounts of one thing", () => {
  it.each([
    [["2", "1"], "3"],
    [["200 g", "100 g"], "300 g"],
    [["200g", "100 G"], "300 g"],
    [["1 tin", "1 tin"], "2 tins"],
    [["1 loaf", "2 loaves"], "3 loaves"],
    [["½", "½"], "1"],
    [["1,5 kg", "0.25 kg"], "1,75 kg"],
    [["0.1 l", "0.2 l"], "0.3 l"],
  ])("adds %j up to %s", (amounts, total) => {
    expect(addAmounts(amounts)).toBe(total);
  });

  it("keeps amounts that don't add up side by side, each in full", () => {
    expect(addAmounts(["2", "200 g"])).toBe("2 + 200 g");
    expect(addAmounts(["1 kg", "200 g", "2", "1 kg"])).toBe("2 kg + 200 g + 2");
  });

  it("counts a line without an amount as one beside plain counts, and adds nothing to a unit", () => {
    expect(addAmounts([null, "2"])).toBe("3");
    expect(addAmounts([null, "2", "200 g"])).toBe("3 + 200 g");
    expect(addAmounts([null, "200 g"])).toBe("200 g");
    expect(addAmounts([null, null])).toBeNull();
    // A one that was written down is kept
    expect(addAmounts(["1", "200 g"])).toBe("1 + 200 g");
  });

  it("fits an item's 20 characters by leaving whole amounts out, never cutting one", () => {
    expect(fitAmount("2 + 200 g")).toBe("2 + 200 g");
    expect(fitAmount("12 + 200 g + 3 tins")).toBe("12 + 200 g + 3 tins");
    expect(fitAmount("12 + 200 g + 13 tins")).toBe("12 + 200 g + 13 tins");
    expect(fitAmount("12 + 200 g + 1.5 tins")).toBe("12+200 g+1.5 tins");
    expect(fitAmount("12 bottles + 200 g + 3 cartons")).toBe("12 bottles + 200 g");
  });

  it.each([
    ["12", "6"],
    ["500g", "500 g"],
    [null, "1"],
    ["3 tins", "1 tin"],
    ["200 g + 2", "2 + 100 g"],
    ["a few", "A few"],
  ])("finds %s enough for %s", (listed, needed) => {
    expect(coversAmount(listed, needed)).toBe(true);
  });

  it.each([
    ["1", "2"],
    [null, "2"],
    ["1 kg", "200 g"],
    ["2", "200 g"],
    ["2", "2 + 200 g"],
    ["a few", "3"],
  ])("doesn't find %s enough for %s", (listed, needed) => {
    expect(coversAmount(listed, needed)).toBe(false);
  });
});
