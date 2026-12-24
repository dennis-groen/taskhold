import { expect, it } from "vitest";

import { longestWordEms } from "./title-width.ts";

it("measures the longest word, not the whole title", () => {
  expect(longestWordEms("The Featherstonehaugh Flat")).toBe(longestWordEms("Featherstonehaugh"));
});

it("lets a line end after a hyphen", () => {
  expect(longestWordEms("Smith-Featherstonehaugh")).toBe(longestWordEms("Featherstonehaugh"));
});

it("counts wide letters as wider than narrow ones", () => {
  expect(longestWordEms("mmmm")).toBeGreaterThan(longestWordEms("noon"));
  expect(longestWordEms("noon")).toBeGreaterThan(longestWordEms("till"));
});

it("has a width to divide by for a title with no words", () => {
  expect(longestWordEms("")).toBe(1);
  expect(longestWordEms(" - ")).toBe(1);
});
