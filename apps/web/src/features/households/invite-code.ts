import { INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH } from "@taskhold/api/invite-code";

export { INVITE_CODE_LENGTH };

export const INVITE_CODE_PATTERN = `^[${INVITE_CODE_ALPHABET}${INVITE_CODE_ALPHABET.toLowerCase()}]*$`;

export function extractInviteCode(input: string): string {
  const fromLink = /\/join\/([^/?#\s]+)/i.exec(input)?.[1] ?? input;
  return Array.from(fromLink.toUpperCase())
    .filter((char) => INVITE_CODE_ALPHABET.includes(char))
    .slice(0, INVITE_CODE_LENGTH)
    .join("");
}

export function formatInviteCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function inviteLink(code: string): string {
  return `${window.location.origin}/join/${formatInviteCode(code)}`;
}
