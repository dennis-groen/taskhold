import { describe, expect, it } from "vitest";

import { dueOnceHome, heldUntil } from "./chore-dates.ts";

describe("heldUntil", () => {
  const me = { id: "me", name: "Dennis Groen" };
  const sam = { id: "sam", name: "Sam Lee" };

  it("says whose return a held chore waits for", () => {
    expect(heldUntil({ assignee: me }, "me")).toBe("Waits until you're back");
    expect(heldUntil({ assignee: sam }, "me")).toBe("Waits until Sam's back");
    expect(heldUntil({ assignee: null }, "me")).toBe("Waits until you're all back");
  });
});

describe("dueOnceHome", () => {
  const today = "2027-01-02";
  const trip = { firstDay: "2027-01-01", lastDay: "2027-01-05", memberIds: ["me"] };
  const home = { trips: [trip], memberIds: ["me", "sam"], today };
  const chore = { repeat: null, dueOn: today, assigneeId: "me" };

  it("is the day someone is home again when the chore waits for them", () => {
    expect(dueOnceHome(chore, home)).toBe("2027-01-06");
  });

  it("is its own day when someone who can do it is home", () => {
    expect(dueOnceHome({ ...chore, assigneeId: null }, home)).toBe(today);
    expect(dueOnceHome({ ...chore, assigneeId: "sam" }, home)).toBe(today);
    expect(dueOnceHome({ ...chore, dueOn: null }, home)).toBeNull();
  });
});
