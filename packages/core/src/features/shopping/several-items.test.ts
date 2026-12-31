import { describe, expect, it } from "vitest";

import { parseEntry } from "./item-entry.ts";
import { pastedItems, splitEntries } from "./several-items.ts";

describe("several items typed at once", () => {
  it("are one each for every comma, semicolon or line, whatever the spacing", () => {
    expect(splitEntries("milk, bread,2 eggs;tea\n\n coffee ,")).toEqual([
      "milk",
      "bread",
      "2 eggs",
      "tea",
      "coffee",
    ]);
  });

  it("keep a decimal comma in its number", () => {
    expect(splitEntries("1,5 kg potatoes")).toEqual(["1,5 kg potatoes"]);
    expect(splitEntries("0,5 l cream, leeks")).toEqual(["0,5 l cream", "leeks"]);
  });

  it("give an amount on its own to the item before it, unless it has one", () => {
    expect(splitEntries("milk, eggs, 6").map((line) => parseEntry(line))).toEqual([
      { name: "milk", quantity: null },
      { name: "eggs", quantity: "6" },
    ]);
    expect(splitEntries("eggs,6").map((line) => parseEntry(line))).toEqual([
      { name: "eggs", quantity: "6" },
    ]);
    expect(splitEntries("2 eggs, 6")).toEqual(["2 eggs"]);
  });

  it("go on once each, and never longer than the API takes", () => {
    expect(splitEntries("Milk, milk, eggs")).toEqual(["Milk", "eggs"]);
    expect(splitEntries(`${"a".repeat(120)}, tea`)[0]).toHaveLength(100);
  });
});

describe("pasting a note", () => {
  it("turns its lines into items, without bullets, numbers or tick boxes", () => {
    expect(pastedItems("- milk\n• 2 bread\r\n\n1. eggs\n- [x] tea\n[ ] jam\n")).toBe(
      "milk, 2 bread, eggs, tea, jam",
    );
  });

  it("leaves a single line as it is, and an amount at its start alone", () => {
    expect(pastedItems("oat milk\n")).toBeNull();
    expect(pastedItems("2 milk\n1.5 kg flour")).toBe("2 milk, 1.5 kg flour");
  });
});
