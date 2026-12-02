import { useRef, useState } from "react";

import { CheckIcon, CopyIcon, LinkIcon, ShareNetworkIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { firstName } from "@/lib/shared-with.ts";

import type { Household } from "../households.api.ts";
import { formatInviteCode, inviteLink } from "../invite-code.ts";
import { InviteCodeSlots } from "./InviteCodeSlots.tsx";
import { NewInviteCodeButton } from "./NewInviteCodeButton.tsx";

// Phones get the system share sheet; desktops copy, which is what people do there
const canShare =
  typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;

/**
 * The household's invite code in its eight cells, with Share link and Copy code under it. The
 * owner can swap it for a new one; everyone else is told who can.
 */
export function InviteCodeCard({
  household,
  viewerId,
  reveal = false,
}: {
  household: Household;
  viewerId: string;
  /** Plays the code in cell by cell, as right after making the household */
  reveal?: boolean;
}) {
  // Set after the owner replaces the code, so the new one plays in like a fresh one
  const [replaced, setReplaced] = useState(false);

  const owner = household.members.find((member) => member.role === "owner");
  const isOwner = owner?.id === viewerId;
  const code = formatInviteCode(household.inviteCode);
  const link = inviteLink(household.inviteCode);
  const { copied, copyBlocked, linkRef, copy, forget } = useCopyInvite(link, code);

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

  return (
    <div className="rounded-[1.375rem] bg-card p-4 shadow-card">
      <div className="flex items-center justify-between gap-2 pb-3">
        <h3 className="text-sm font-[750]">
          <label htmlFor="invite-code">Invite code</label>
        </h3>
        {isOwner && (
          <NewInviteCodeButton
            onReplaced={() => {
              forget();
              setReplaced(true);
            }}
          />
        )}
      </div>
      <InviteCodeSlots
        // A new code remounts the slots so the reveal plays again
        key={household.inviteCode}
        id="invite-code"
        value={household.inviteCode}
        readOnly
        reveal={reveal || replaced}
      />
      <div className="mt-4 grid grid-cols-2 gap-2">
        {canShare ? (
          <Button
            size="xl"
            className="bg-foreground text-background hover:bg-foreground/90"
            onClick={() => void share()}
          >
            <ShareNetworkIcon />
            Share link
          </Button>
        ) : (
          <CopyButton
            what="link"
            copied={copied === "link"}
            className="bg-foreground text-background hover:bg-foreground/90"
            onCopy={() => void copy("link")}
          />
        )}
        <CopyButton
          what="code"
          copied={copied === "code"}
          variant="secondary"
          onCopy={() => void copy("code")}
        />
      </div>
      <span className="sr-only" aria-live="polite">
        {copied ? `${copied === "link" ? "Link" : "Code"} copied` : ""}
      </span>
      {copyBlocked && (
        <output className="mt-3 block text-sm">
          Your browser blocked copying. Copy the selected link with Ctrl+C or ⌘C:
          <span ref={linkRef} className="mt-1 block font-mono text-[0.8125rem] break-all">
            {link}
          </span>
        </output>
      )}
      <p className="mt-3 text-[0.8125rem] text-muted-foreground">
        {isOwner
          ? "Anyone with this code can join, so only share it with people you live with."
          : `Only ${owner ? firstName(owner.name) : "the owner"}, the owner, can make a new code or remove people.`}
      </p>
    </div>
  );
}

type Copyable = "link" | "code";

/**
 * Copies the link or the code, and says so for two seconds. When the browser blocks the
 * clipboard, shows the link selected (in the element `linkRef` points at), so copying it by hand
 * is one shortcut away.
 */
function useCopyInvite(link: string, code: string) {
  const [copied, setCopied] = useState<Copyable | null>(null);
  const [copyBlocked, setCopyBlocked] = useState(false);
  const linkRef = useRef<HTMLSpanElement>(null);

  async function copy(what: Copyable) {
    try {
      await navigator.clipboard.writeText(what === "link" ? link : code);
    } catch {
      setCopyBlocked(true);
      requestAnimationFrame(() => {
        if (linkRef.current) window.getSelection()?.selectAllChildren(linkRef.current);
      });
      return;
    }
    setCopyBlocked(false);
    setCopied(what);
    setTimeout(() => setCopied((current) => (current === what ? null : current)), 2000);
  }

  /** For a new code: what was copied was the old one */
  function forget() {
    setCopied(null);
    setCopyBlocked(false);
  }

  return { copied, copyBlocked, linkRef, copy, forget };
}

function CopyButton({
  what,
  copied,
  variant,
  className,
  onCopy,
}: {
  what: Copyable;
  copied: boolean;
  variant?: "secondary";
  className?: string;
  onCopy: () => void;
}) {
  const Icon = what === "link" ? LinkIcon : CopyIcon;
  return (
    <Button size="xl" variant={variant} className={className} onClick={onCopy}>
      {copied ? <CheckIcon /> : <Icon />}
      {copied ? `${what === "link" ? "Link" : "Code"} copied` : `Copy ${what}`}
    </Button>
  );
}
