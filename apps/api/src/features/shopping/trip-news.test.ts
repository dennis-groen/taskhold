import { describe, expect, it } from "vitest";

import { doneShopping, namesInWords, newOnList } from "./trip-news.ts";

describe("names in words", () => {
  it("joins up to three with and, then counts the rest", () => {
    expect(namesInWords(["Oat milk"])).toBe("Oat milk");
    expect(namesInWords(["Oat milk", "eggs"])).toBe("Oat milk and eggs");
    expect(namesInWords(["Oat milk", "eggs", "bread"])).toBe("Oat milk, eggs and bread");
    expect(namesInWords(["Oat milk", "eggs", "bread", "rice", "tea"])).toBe(
      "Oat milk, eggs, bread and 2 more",
    );
  });
});

describe("what's new on the list", () => {
  it("names two people who added things, and only says housemates for more", () => {
    const two = newOnList("Groceries", [
      { name: "Eggs", addedBy: "Hannah" },
      { name: "Tea", addedBy: "Noor" },
    ]);
    expect(two?.body).toBe("Eggs and Tea · from Hannah and Noor");
    const three = newOnList("Groceries", [
      { name: "Eggs", addedBy: "Hannah" },
      { name: "Tea", addedBy: "Noor" },
      { name: "Rice", addedBy: null },
    ]);
    expect(three?.body).toBe("Eggs, Tea and Rice · from your housemates");
  });

  it("is nothing when there's nothing new", () => {
    expect(newOnList("Groceries", [])).toBeNull();
  });
});

describe("done shopping", () => {
  it("puts what's still to get first, then what was got", () => {
    expect(doneShopping(["Sam Shopper"], "Groceries", 8, ["oat milk", "eggs"])).toEqual({
      title: "Sam is done shopping",
      body: "Still on Groceries: oat milk and eggs. Got 8 things.",
    });
    expect(doneShopping(["Sam"], "Groceries", 1, []).body).toBe("Got the 1 thing on Groceries.");
    expect(doneShopping(["Sam"], "Groceries", 0, ["oat milk"]).body).toBe(
      "Still on Groceries: oat milk.",
    );
    expect(doneShopping([], "Groceries", 0, [])).toEqual({
      title: "Someone is done shopping",
      body: "Nothing left on Groceries.",
    });
  });

  it("names everyone who was on the trip", () => {
    expect(doneShopping(["Sam Shopper", "Noor Out"], "Groceries", 11, []).title).toBe(
      "Sam and Noor are done shopping",
    );
    expect(doneShopping(["Sam", "Noor", "Kim", "Jo"], "Groceries", 11, []).title).toBe(
      "Sam, Noor and 2 others are done shopping",
    );
  });

  it("cuts long names short so the lock screen keeps the point", () => {
    const { body } = doneShopping(["Sam"], "Saturday BBQ at the allotment", 2, [
      "Extra mature cheddar, the big block from the deli",
    ]);
    expect(body).toBe(
      "Still on Saturday BBQ at the all…: Extra mature cheddar, the b…. Got 2 things.",
    );
  });
});
