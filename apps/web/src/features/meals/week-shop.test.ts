import { describe, expect, it } from "vitest";

import { mealsAskingFor } from "./week-shop.ts";

const lasagne = { name: "Lasagne", ingredients: ["2 onions", "Mince"] };
const soup = { name: "Soup", ingredients: ["Onion"] };

describe("which lunches ask for a thing", () => {
  it("names each meal once, even when it's planned twice", () => {
    expect(mealsAskingFor(["2 onions"], [lasagne, soup, lasagne])).toBe("Lasagne");
    expect(mealsAskingFor(["2 onions", "Onion"], [lasagne, soup])).toBe("Lasagne, Soup");
    expect(mealsAskingFor(["Rice"], [lasagne, soup])).toBe("");
  });
});
