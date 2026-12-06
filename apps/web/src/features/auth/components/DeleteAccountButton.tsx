import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";

import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { TrashIcon } from "@/components/icons.ts";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { forgetOfflineCache } from "@/lib/offline-cache.ts";
import { forgetPushDevice } from "@/lib/push-device.ts";

import { deleteAccount } from "../auth.api.ts";
import { m } from "@/paraglide/messages.js";

export type HouseholdSummary = {
  name: string;
  /** Oldest first, the order the API uses to pick the next owner */
  members: { id: string; name: string; role: "owner" | "member" }[];
};

export function DeleteAccountButton({
  household,
  currentUserId,
}: {
  /** Null when the person isn't in a household */
  household: HouseholdSummary | null;
  currentUserId: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return (
    <ConfirmDialog
      trigger={
        <SettingButton
          icon={TrashIcon}
          tone="danger"
          title={m.auth_delete_account()}
          sub={m.auth_delete_account_sub()}
        />
      }
      title={m.auth_delete_title()}
      description={m.auth_delete_description({
        consequences: consequences(household, currentUserId),
      })}
      confirmLabel={m.auth_delete_account()}
      destructive
      onConfirm={async () => {
        await deleteAccount();
        // The server removed the account's devices; this unsubscribes the browser too
        await forgetPushDevice();
        // Nothing from the deleted account should be on screen, in memory or on the device afterwards
        forgetOfflineCache(queryClient);
        await navigate({ to: "/" });
      }}
    />
  );
}

function consequences(household: HouseholdSummary | null, currentUserId: string): string {
  if (!household) return m.auth_delete_alone();

  const me = household.members.find((member) => member.id === currentUserId);
  const successor = household.members.find((member) => member.id !== currentUserId);
  if (!successor) {
    return m.auth_delete_last({ household: household.name });
  }
  return me?.role === "owner"
    ? m.auth_delete_owner({ household: household.name, successor: successor.name })
    : m.auth_delete_member({ household: household.name });
}
