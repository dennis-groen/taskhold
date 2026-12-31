import { describe, expect, it } from "vitest";

import { heldUntil } from "./chore-dates.ts";

describe("heldUntil", () => {
  const me = { id: "me", name: "Dennis Groen" };
  const sam = { id: "sam", name: "Sam Lee" };

  it("says whose return a held chore waits for", () => {
    expect(heldUntil({ assignee: me }, "me")).toBe("Waits until you're back");
    expect(heldUntil({ assignee: sam }, "me")).toBe("Waits until Sam's back");
    expect(heldUntil({ assignee: null }, "me")).toBe("Waits until you're all back");
  });
});
