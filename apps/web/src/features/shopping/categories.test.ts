import { describe, expect, it } from "vitest";

import { categorize, type Category } from "./categories.ts";

const EXAMPLES: [string, Category][] = [
  // The plain cases, as people type them
  ["Milk", "Dairy & Eggs"],
  ["2 baguettes", "Bakery"],
  ["Crème fraîche", "Dairy & Eggs"],
  // A longer phrase beats the word inside it
  ["coconut milk", "Pantry"],
  ["red peppers", "Produce"],
  // The main word comes last
  ["chocolate milk", "Dairy & Eggs"],
  ["milk chocolate", "Snacks & Sweets"],
  // Words that change everything
  ["frozen peas", "Frozen"],
  // Words inside other words don't count
  ["hamburger", "Other"],
  // Nothing it knows
  ["birthday card", "Other"],
  ["constructor", "Other"],
  ["", "Other"],
];

describe("categorizing shopping items", () => {
  it.each(EXAMPLES)("%s → %s", (name, category) => {
    expect(categorize(name)).toBe(category);
  });
});
