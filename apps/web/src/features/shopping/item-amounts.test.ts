import { describe, expect, it } from "vitest";

import { addAmounts, fitAmount, sameAmount } from "./item-amounts.ts";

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

  it("counts a line without an amount as one beside a line with one, and as nothing alone", () => {
    expect(addAmounts([null, "2"])).toBe("3");
    expect(addAmounts([null, null])).toBeNull();
    expect(addAmounts([null, "200 g"])).toBe("1 + 200 g");
  });

  it("fits an item's 20 characters by leaving whole amounts out, never cutting one", () => {
    expect(fitAmount("2 + 200 g")).toBe("2 + 200 g");
    expect(fitAmount("12 + 200 g + 3 tins")).toBe("12 + 200 g + 3 tins");
    expect(fitAmount("12 + 200 g + 13 tins")).toBe("12 + 200 g + 13 tins");
    expect(fitAmount("12 + 200 g + 1.5 tins")).toBe("12+200 g+1.5 tins");
    expect(fitAmount("12 bottles + 200 g + 3 cartons")).toBe("12 bottles + 200 g");
  });

  it("tells the same amount written differently from another one", () => {
    expect(sameAmount("500g", "500 g")).toBe(true);
    expect(sameAmount(null, "1")).toBe(true);
    expect(sameAmount("2+200 g", "200 g + 2")).toBe(true);
    expect(sameAmount("2", "3")).toBe(false);
    expect(sameAmount("2 kg", "2 g")).toBe(false);
  });
});
