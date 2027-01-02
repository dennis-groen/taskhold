import { describe, expect, it } from "vitest";

import { firstKind, nameProblem, showsOn, whoWillSee } from "./add-thing.ts";

const noor = { id: "noor", name: "Noor Bakker" };
const sam = { id: "sam", name: "Sam de Vries" };

it("opens on what the page is about, and on an item from Today", () => {
  expect(["today", "chores", "todos"].map(firstKind)).toEqual(["item", "chore", "todo"]);
});

describe("a name", () => {
  it("has to be there", () => {
    expect(nameProblem("chore", "  ")).toBe("Give the chore a name.");
    expect(nameProblem("todo", "Call the dentist")).toBeNull();
  });

  it("can be too long after switching from a kind that holds more", () => {
    expect(nameProblem("chore", "a".repeat(60))).toBeNull();
    expect(nameProblem("chore", "a".repeat(61))).toBe(
      "That's too long for a chore: 60 letters at most.",
    );
  });
});

describe("who will see it", () => {
  const home = { others: [noor, sam], inTheShop: [] };

  it("is the household for items and chores, and only you for a to-do", () => {
    expect(whoWillSee("item", home)).toBe("Noor and Sam will see it");
    expect(whoWillSee("chore", home)).toBe("Noor and Sam will see it");
    expect(whoWillSee("todo", home)).toBe("Only you will see it");
    expect(whoWillSee("chore", { others: [], inTheShop: [] })).toBe(
      "Everyone who joins will see it",
    );
  });

  it("names who's in the shop for an item", () => {
    const out = { others: [noor, sam], inTheShop: [noor] };
    expect(whoWillSee("item", out)).toBe("Noor sees it in the shop");
    expect(whoWillSee("item", { ...out, inTheShop: [noor, sam] })).toBe(
      "Noor and Sam see it in the shop",
    );
    expect(whoWillSee("chore", out)).toBe("Noor and Sam will see it");
  });
});

describe("whether a new one shows on the page it was added from", () => {
  const day = { viewerId: "me", today: "2027-01-02" };

  it("does on Today when it's yours or anyone's, and due", () => {
    expect(showsOn("today", { kind: "chore", dueOn: "2027-01-02" }, day)).toBe(true);
    expect(showsOn("today", { kind: "todo", dueOn: "2027-01-01" }, day)).toBe(true);
    expect(showsOn("today", { kind: "chore", dueOn: "2027-01-02", assigneeId: "me" }, day)).toBe(
      true,
    );
  });

  it("doesn't on Today when it's later, undated or someone else's", () => {
    expect(showsOn("today", { kind: "chore", dueOn: "2027-01-03" }, day)).toBe(false);
    expect(showsOn("today", { kind: "todo", dueOn: null }, day)).toBe(false);
    expect(showsOn("today", { kind: "chore", dueOn: "2027-01-02", assigneeId: "sam" }, day)).toBe(
      false,
    );
  });

  it("does on its own page only", () => {
    expect(showsOn("chores", { kind: "chore", dueOn: null }, day)).toBe(true);
    expect(showsOn("chores", { kind: "todo", dueOn: "2027-01-02" }, day)).toBe(false);
  });
});
