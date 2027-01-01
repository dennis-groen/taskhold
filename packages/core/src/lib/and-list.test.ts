import { expect, it } from "vitest";

import { andList } from "./and-list.ts";

it.each([
  [[], ""],
  [["Mon"], "Mon"],
  [["Mon", "Thu"], "Mon and Thu"],
  [["Mon", "Wed", "Fri"], "Mon, Wed and Fri"],
])("joins %j as a sentence would", (words, sentence) => {
  expect(andList(words)).toBe(sentence);
});
