// The Join page's invite code: what's typed, what the API said about it, and whether the code's
// cells show at all. A link that brought a code that works goes straight to the household.
import { INVITE_CODE_LENGTH } from "./invite-code.ts";
import type { InviteLookup } from "./households.api.ts";

export type InviteEntry = {
  code: string;
  lookup: InviteLookup;
  /** Whether the cells show, to type or change a code */
  entering: boolean;
};

/** As the page opens, with the code from an invite link (if any) already looked up */
export function openEntry(code: string, lookup: InviteLookup): InviteEntry {
  return { code, lookup, entering: lookup.status !== "found" };
}

/** After typing or pasting. A whole code is `loading`: look it up, then hand the answer to `answered` */
export function typed(entry: InviteEntry, code: string): InviteEntry {
  const whole = code.length === INVITE_CODE_LENGTH;
  return { ...entry, code, lookup: { status: whole ? "loading" : "idle" } };
}

/** The API's answer about `code`, dropped if the code has been changed since it was asked */
export function answered(entry: InviteEntry, code: string, lookup: InviteLookup): InviteEntry {
  return entry.code === code ? { ...entry, lookup } : entry;
}

/** "Use another code" on an invite that came in through a link */
export function anotherCode(entry: InviteEntry): InviteEntry {
  return { ...typed(entry, ""), entering: true };
}

/** Who is in the household already, for the line under its name */
export function whoIsHere(members: readonly { name: string }[]): string {
  const [first, second] = members.map(({ name }) => name.trim().split(/\s+/)[0] ?? name);
  if (!first) return "Nobody has joined yet.";
  if (!second) return `${first} is already here.`;
  if (members.length === 2) return `${first} and ${second} are already here.`;
  const others = members.length - 2;
  return `${first}, ${second} and ${others} ${others === 1 ? "other" : "others"} are already here.`;
}
