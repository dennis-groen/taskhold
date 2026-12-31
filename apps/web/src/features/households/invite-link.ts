import { formatInviteCode } from "@taskhold/core/features/households/invite-code.ts";

export function inviteLink(code: string): string {
  return `${window.location.origin}/join/${formatInviteCode(code)}`;
}
