import { INVITE_CODE_LENGTH } from "./invite-code.ts";
import type { InviteLookup } from "./households.api.ts";

export type InviteEntry = {
  code: string;
  lookup: InviteLookup;
  entering: boolean;
};

export function openEntry(code: string, lookup: InviteLookup): InviteEntry {
  return { code, lookup, entering: lookup.status !== "found" };
}

export function typed(entry: InviteEntry, code: string): InviteEntry {
  const whole = code.length === INVITE_CODE_LENGTH;
  return { ...entry, code, lookup: { status: whole ? "loading" : "idle" } };
}

export function answered(entry: InviteEntry, code: string, lookup: InviteLookup): InviteEntry {
  return entry.code === code ? { ...entry, lookup } : entry;
}

export function anotherCode(entry: InviteEntry): InviteEntry {
  return { ...typed(entry, ""), entering: true };
}

export function whoIsHere(members: readonly { name: string }[]): string {
  const [first, second] = members.map(({ name }) => name.trim().split(/\s+/)[0] ?? name);
  if (!first) return "Nobody has joined yet.";
  if (!second) return `${first} is already here.`;
  if (members.length === 2) return `${first} and ${second} are already here.`;
  const others = members.length - 2;
  return `${first}, ${second} and ${others} ${others === 1 ? "other" : "others"} are already here.`;
}
