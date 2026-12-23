import type { ReactNode } from "react";

import { CrownSimpleIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";

/** The role comes with the whole household, a moment after the names kept on the device */
type Member = { id: string; name: string; image: string | null; role?: "owner" | "member" };

/**
 * Member rows, for inside a Group: a face in their colour, their name, and whether they own it.
 * Without roles the rows keep their height, so nothing moves when those arrive.
 */
export function HouseholdMembers<T extends Member>({
  members,
  currentUserId,
  renderAction,
}: {
  members: T[];
  currentUserId: string;
  /** Optional control at the end of a member's row, e.g. a remove button */
  renderAction?: (member: T) => ReactNode;
}) {
  return (
    <ul className="divide-y divide-border">
      {members.map((member) => (
        <li key={member.id} className="flex min-h-15 items-center gap-3.5 py-2.5 pr-3 pl-4">
          <UserAvatar name={member.name} image={member.image} size="lg" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-[1.0625rem] font-[650]">
              <span className="min-w-0 leading-tight break-words">{member.name}</span>
              {member.id === currentUserId && (
                <span className="shrink-0 rounded-md bg-muted px-[7px] py-0.5 text-xs font-bold text-muted-foreground">
                  You
                </span>
              )}
            </span>
            <span className="flex min-h-5 items-center gap-1 text-sm text-muted-foreground">
              {member.role === "owner" && (
                <CrownSimpleIcon aria-hidden weight="fill" className="size-3.5 text-area-fg" />
              )}
              {member.role && (member.role === "owner" ? "Owner" : "Member")}
            </span>
          </span>
          {renderAction?.(member)}
        </li>
      ))}
    </ul>
  );
}
