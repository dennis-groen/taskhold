import { describe, expect, it } from "vitest";

import { sendTarget } from "./last-list.ts";

const groceries = { id: "groceries", name: "Groceries" };
const market = { id: "market", name: "Market" };

describe("the list a tap sends to", () => {
  it("is the one this device sent to last", () => {
    expect(sendTarget([groceries, market], "market")).toBe(market);
  });

  it("is asked for when none was sent to yet, or that list is gone", () => {
    expect(sendTarget([groceries, market], null)).toBeNull();
    expect(sendTarget([groceries, market], "deleted")).toBeNull();
  });

  it("is the only list there is", () => {
    expect(sendTarget([groceries], "deleted")).toBe(groceries);
    expect(sendTarget([], "deleted")).toBeNull();
  });
});
