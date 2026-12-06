import { useNavigate } from "@tanstack/react-router";

import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { DoorOpenIcon } from "@/components/icons.ts";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { notify } from "@/lib/feedback.ts";
import { firstName } from "@/lib/shared-with.ts";

import { leaveHousehold, type Household } from "../households.api.ts";
import { m } from "@/paraglide/messages.js";

/** The Household page's last row: asks, then takes the person out and back to onboarding */
export function LeaveHouseholdButton({
  household,
  currentUserId,
}: {
  household: Household;
  currentUserId: string;
}) {
  const navigate = useNavigate();
  const me = household.members.find((member) => member.id === currentUserId);
  // Members come oldest first, the same order the API uses to pick the next owner
  const successor = household.members.find((member) => member.id !== currentUserId);

  const copy = !successor
    ? {
        title: m.households_leave_delete_title({ household: household.name }),
        description: m.households_leave_delete_description({ household: household.name }),
        confirmLabel: m.households_leave_delete_confirm(),
        sub: m.households_leave_delete_sub(),
      }
    : {
        title: m.households_leave_title({ household: household.name }),
        description:
          me?.role === "owner"
            ? m.households_leave_owner_description({ name: successor.name })
            : m.households_leave_description(),
        confirmLabel: m.households_leave_confirm(),
        sub:
          me?.role === "owner"
            ? m.households_leave_owner_sub({ name: firstName(successor.name) })
            : m.households_leave_sub(),
      };

  return (
    <ConfirmDialog
      trigger={
        <SettingButton
          icon={DoorOpenIcon}
          tone="danger"
          title={m.households_leave({ household: household.name })}
          sub={copy.sub}
        />
      }
      title={copy.title}
      description={copy.description}
      confirmLabel={copy.confirmLabel}
      destructive
      onConfirm={async () => {
        await leaveHousehold();
        await navigate({ to: "/onboarding" });
        notify(
          successor
            ? m.households_left({ household: household.name })
            : m.households_deleted({ household: household.name }),
        );
      }}
    />
  );
}
