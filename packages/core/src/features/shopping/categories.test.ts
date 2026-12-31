import { describe, expect, it } from "vitest";

import { categorize, type Category } from "./categories.ts";

const EXAMPLES: [string, Category][] = [
  ["Milk", "Dairy & Eggs"],
  ["2 baguettes", "Bakery"],
  ["Crème fraîche", "Dairy & Eggs"],
  ["coconut milk", "Pantry"],
  ["red peppers", "Produce"],
  ["chocolate milk", "Dairy & Eggs"],
  ["milk chocolate", "Snacks & Sweets"],
  ["frozen peas", "Frozen"],
  ["hamburger", "Other"],
  ["birthday card", "Other"],
  ["constructor", "Other"],
  ["", "Other"],
];

describe("categorizing shopping items", () => {
  it.each(EXAMPLES)("%s → %s", (name, category) => {
    expect(categorize(name)).toBe(category);
  });
});
