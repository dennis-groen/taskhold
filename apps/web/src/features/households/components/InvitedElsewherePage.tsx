import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

import type { InviteLookup } from "../households.api.ts";
import { inviteForMember } from "../invite-for-member.ts";
import { SetupSlab } from "./SetupSlab.tsx";

/**
 * An invite link opened by someone who is in a household already. It moves nobody: they stay, or
 * leave from Household themselves and open the link again. A demo visitor gets `signIn` instead,
 * since a demo can't join anything.
 */
export function InvitedElsewherePage({
  lookup,
  mine,
  user,
  signIn,
}: {
  lookup: InviteLookup;
  mine: { name: string; invited: boolean };
  user: { id: string; name: string };
  signIn?: ReactNode;
}) {
  const { title, line, canSwitch } = inviteForMember(lookup, mine);
  const stay = (
    <Link
      to="/lists"
      className={cn(
        buttonVariants({ size: "xl", variant: signIn ? "outline" : "default" }),
        "w-full",
      )}
    >
      <span className="truncate">
        {signIn ? "Back to the demo" : canSwitch ? `Stay in ${mine.name}` : "Go to Shopping"}
      </span>
    </Link>
  );
  if (signIn) {
    return (
      <>
        <SetupSlab title="You're trying the demo" people={[user]}>
          Sign in with Google to accept this invite. The demo stays behind.
        </SetupSlab>
        <div className="mt-6 flex flex-col gap-3">
          {signIn}
          {stay}
        </div>
      </>
    );
  }
  return (
    <>
      <SetupSlab title={title} people={[user]}>
        {line}
      </SetupSlab>
      <div className="mt-6 flex flex-col gap-3">
        {stay}
        {canSwitch && (
          <>
            <Link
              to="/household"
              className={cn(buttonVariants({ size: "xl", variant: "outline" }), "w-full")}
            >
              Go to Household
            </Link>
            <p className="px-1 text-sm text-pretty text-muted-foreground">
              To switch, leave {mine.name} at the foot of Household, then open the invite again.
            </p>
          </>
        )}
      </div>
    </>
  );
}
