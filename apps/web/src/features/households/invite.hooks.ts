import { useRef, useState } from "react";

import { formatInviteCode } from "@taskhold/core/features/households/invite-code.ts";
import { inviteLink } from "./invite-link.ts";

export const canShare =
  typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;

export type Copyable = "link" | "code";

export function useInvite(household: { name: string; inviteCode: string }) {
  const code = formatInviteCode(household.inviteCode);
  const link = inviteLink(household.inviteCode);
  const [copied, setCopied] = useState<Copyable | null>(null);
  const [copyBlocked, setCopyBlocked] = useState(false);
  const linkRef = useRef<HTMLSpanElement>(null);

  async function share() {
    try {
      await navigator.share({
        title: `Join ${household.name} on taskhold`,
        text: `Join ${household.name} on taskhold. Invite code: ${code}`,
        url: link,
      });
    } catch {}
  }

  async function copy(what: Copyable): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(what === "link" ? link : code);
    } catch {
      setCopyBlocked(true);
      requestAnimationFrame(() => {
        if (linkRef.current) window.getSelection()?.selectAllChildren(linkRef.current);
      });
      return false;
    }
    setCopyBlocked(false);
    setCopied(what);
    setTimeout(() => setCopied((current) => (current === what ? null : current)), 2000);
    return true;
  }

  function forget() {
    setCopied(null);
    setCopyBlocked(false);
  }

  return { link, copied, copyBlocked, linkRef, share, copy, forget };
}
