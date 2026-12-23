// An invite link opened by someone who is in a household already. Nobody is moved: the page says
// what the invite is for, and what to do to accept it.
import type { InviteLookup } from "./households.api.ts";

export type InviteForMember = { title: string; line: string; canSwitch: boolean };

export function inviteForMember(
  lookup: InviteLookup,
  /** The household they're in, and whether the invite is for that one */
  mine: { name: string; invited: boolean },
): InviteForMember {
  const title = `You're already in ${mine.name}`;
  if (mine.invited) {
    return { title, line: "This invite is for the household you're in.", canSwitch: false };
  }
  if (lookup.status !== "found") {
    const line =
      lookup.status === "wrong"
        ? "This invite doesn't work any more, so there's nothing to join."
        : "This invite is for another household. You can be in one at a time.";
    return { title, line, canSwitch: lookup.status !== "wrong" };
  }
  const line = `This invite is for ${lookup.invite.householdName}. You can be in one household at a time.`;
  return { title, line, canSwitch: true };
}
