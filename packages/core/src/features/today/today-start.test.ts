import { expect, it } from "vitest";

import { startersLeft } from "./today-start.ts";

it("starts a new household with all three, and drops each once it's done", () => {
  expect(startersLeft({ lists: 0, chores: 0, people: 1 })).toEqual(["list", "chore", "invite"]);
  expect(startersLeft({ lists: 1, chores: 0, people: 1 })).toEqual(["chore", "invite"]);
  expect(startersLeft({ lists: 0, chores: 0, people: 2 })).toEqual(["list", "chore"]);
});

it("stops once two are done, so a household that skips one isn't asked forever", () => {
  expect(startersLeft({ lists: 1, chores: 0, people: 2 })).toEqual([]);
  expect(startersLeft({ lists: 1, chores: 3, people: 1 })).toEqual([]);
});
