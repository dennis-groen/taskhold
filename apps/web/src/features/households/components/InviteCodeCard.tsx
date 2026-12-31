import { useState } from "react";

import { CheckIcon, CopyIcon, LinkIcon, ShareNetworkIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { firstName } from "@taskhold/core/lib/shared-with.ts";

import type { Household } from "@taskhold/core/features/households/households.api.ts";
import { canShare, useInvite, type Copyable } from "../invite.hooks.ts";
import { InviteCodeSlots } from "./InviteCodeSlots.tsx";
import { NewInviteCodeButton } from "./NewInviteCodeButton.tsx";

export const STRONG = "bg-foreground text-background hover:bg-foreground/90";

export function InviteCodeCard({
  household,
  viewerId,
  reveal = false,
}: {
  household: Household;
  viewerId: string;
  reveal?: boolean;
}) {
  const [replaced, setReplaced] = useState(false);

  const owner = household.members.find((member) => member.role === "owner");
  const isOwner = owner?.id === viewerId;
  const { link, copied, copyBlocked, linkRef, share, copy, forget } = useInvite(household);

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
        key={household.inviteCode}
        id="invite-code"
        value={household.inviteCode}
        readOnly
        reveal={reveal || replaced}
      />
      <div className="mt-4 grid grid-cols-2 gap-2">
        {canShare ? (
          <Button size="xl" className={STRONG} onClick={() => void share()}>
            <ShareNetworkIcon />
            Share link
          </Button>
        ) : (
          <CopyButton
            what="link"
            copied={copied === "link"}
            className={STRONG}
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
