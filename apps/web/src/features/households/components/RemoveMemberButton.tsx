import { useRouter } from "@tanstack/react-router";
import { useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { UserMinusIcon } from "@/components/icons.ts";
import { MoreMenu } from "@/components/MoreMenu.tsx";
import { notify } from "@/lib/feedback.ts";

import { removeMember, type HouseholdMember } from "../households.api.ts";
import { m } from "@/paraglide/messages.js";

/** A member's ⋯ menu, for the owner: Remove asks first, then takes them out of the household */
export function RemoveMemberButton({
  member,
  householdName,
}: {
  member: HouseholdMember;
  householdName: string;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const firstName = member.name.trim().split(/\s+/)[0] ?? member.name;

  return (
    <>
      <MoreMenu
        label={m.households_more_for({ name: member.name })}
        className="-mr-1"
        items={[
          {
            group: "danger",
            label: m.households_remove({ name: firstName }),
            icon: UserMinusIcon,
            opensDialog: true,
            onSelect: () => setAsking(true),
          },
        ]}
      />
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={m.households_remove_title({ name: member.name })}
        description={m.households_remove_description({ name: firstName, household: householdName })}
        confirmLabel={m.households_remove({ name: firstName })}
        destructive
        onConfirm={async () => {
          await removeMember(member.id);
          await router.invalidate();
          notify(m.households_removed({ name: firstName }), m.households_removed_detail());
        }}
      />
    </>
  );
}
