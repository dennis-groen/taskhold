import { useRef, useState } from "react";

import { formatInviteCode, inviteLink } from "./invite-code.ts";

/** Phones get the system share sheet; desktops copy, which is what people do there */
export const canShare =
  typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;

export type Copyable = "link" | "code";

/**
 * Sharing a household's invite, and copying its link or code, which is said for two seconds. When
 * the browser blocks the clipboard, shows the link selected (in the element `linkRef` points at),
 * so copying it by hand is one shortcut away.
 */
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
    } catch {
      // Closing the share sheet rejects too; nothing to do
    }
  }

  /** False when the browser blocked it */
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

  /** For a new code: what was copied was the old one */
  function forget() {
    setCopied(null);
    setCopyBlocked(false);
  }

  return { link, copied, copyBlocked, linkRef, share, copy, forget };
}
