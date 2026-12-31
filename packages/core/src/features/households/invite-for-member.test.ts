import { describe, expect, it } from "vitest";

import { inviteForMember } from "./invite-for-member.ts";

const mine = { name: "The Flat", invited: false };

describe("an invite opened by someone already in a household", () => {
  it("names both households and offers the way to switch", () => {
    const invite = { householdName: "Canal Street", members: [] };
    expect(inviteForMember({ status: "found", invite }, mine)).toEqual({
      title: "You're already in The Flat",
      line: "This invite is for Canal Street. You can be in one household at a time.",
      canSwitch: true,
    });
  });

  it("offers no switch for an invite to their own household", () => {
    const invite = { householdName: "The Flat", members: [] };
    expect(inviteForMember({ status: "found", invite }, { ...mine, invited: true })).toEqual({
      title: "You're already in The Flat",
      line: "This invite is for the household you're in.",
      canSwitch: false,
    });
  });

  it("doesn't suggest leaving for an invite that no longer works", () => {
    const wrong = { status: "wrong", message: "No household uses this code." } as const;
    expect(inviteForMember(wrong, mine).canSwitch).toBe(false);
  });
});
