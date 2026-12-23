import { DetailedError } from "@taskhold/api/client";
import { describe, expect, it } from "vitest";

import { lookupProblem, type InviteLookup } from "./households.api.ts";
import { anotherCode, answered, openEntry, typed, whoIsHere } from "./invite-entry.ts";

const found: InviteLookup = {
  status: "found",
  invite: { householdName: "Canal Street", members: [{ name: "Robin", image: null }] },
};

describe("entering an invite code", () => {
  it("goes straight to the household when a link brought a code that works", () => {
    expect(openEntry("FQVH79ZK", found).entering).toBe(false);
  });

  it("shows the code to fix when a link brought one that doesn't", () => {
    const wrong: InviteLookup = { status: "wrong", message: "No household uses this code." };
    expect(openEntry("FQVH79ZK", wrong)).toEqual({
      code: "FQVH79ZK",
      lookup: wrong,
      entering: true,
    });
  });

  it("looks a code up once it's whole, and not before", () => {
    const empty = openEntry("", { status: "idle" });
    expect(typed(empty, "FQVH79Z").lookup.status).toBe("idle");
    expect(typed(empty, "FQVH79ZK").lookup.status).toBe("loading");
  });

  it("drops an answer about a code that has been changed since", () => {
    const entry = typed(openEntry("", { status: "idle" }), "FQVH79ZA");
    expect(answered(entry, "FQVH79ZK", found)).toBe(entry);
    expect(answered(entry, "FQVH79ZA", found).lookup).toBe(found);
  });

  it("starts with an empty code after Use another code", () => {
    expect(anotherCode(openEntry("FQVH79ZK", found))).toEqual({
      code: "",
      lookup: { status: "idle" },
      entering: true,
    });
  });
});

describe("why a code couldn't be looked up", () => {
  it("calls the code wrong only when the API says no household uses it", () => {
    const data = { error: { code: "INVITE_NOT_FOUND", message: "No household uses this code." } };
    expect(lookupProblem(new DetailedError("404", { statusCode: 404, detail: { data } }))).toEqual({
      status: "wrong",
      message: "No household uses this code.",
    });
  });

  it("doesn't blame the code when the API couldn't be reached", () => {
    expect(lookupProblem(new TypeError("Failed to fetch"))).toEqual({
      status: "failed",
      message: "Couldn't check this code. Check your connection and try again.",
    });
  });

  it("passes on the API's own reason for not looking", () => {
    const data = { error: { code: "TOO_MANY_INVITE_ATTEMPTS", message: "Wait 15 minutes." } };
    expect(lookupProblem(new DetailedError("429", { statusCode: 429, detail: { data } }))).toEqual({
      status: "failed",
      message: "Wait 15 minutes.",
    });
  });
});

it("says who is already in the household", () => {
  const people = ["Robin van der Berg", "Ilse", "Noor", "Sam"].map((name) => ({ name }));
  expect(whoIsHere([])).toBe("Nobody has joined yet.");
  expect(whoIsHere(people.slice(0, 1))).toBe("Robin is already here.");
  expect(whoIsHere(people.slice(0, 2))).toBe("Robin and Ilse are already here.");
  expect(whoIsHere(people.slice(0, 3))).toBe("Robin, Ilse and 1 other are already here.");
  expect(whoIsHere(people)).toBe("Robin, Ilse and 2 others are already here.");
});
