import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { ComponentProps } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { TrashIcon } from "@/components/icons.ts";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { forgetOfflineCache } from "@/lib/offline-cache.ts";
import { forgetPushDevice } from "@/lib/push-device.ts";

import { deleteAccount } from "../auth.api.ts";

export type HouseholdSummary = {
  name: string;
  /** Oldest first, the order the API uses to pick the next owner */
  members: { id: string; name: string; role: "owner" | "member" }[];
};

type AccountToDelete = {
  /** Null when the person isn't in a household */
  household: HouseholdSummary | null;
  currentUserId: string;
};

/** The settings row that opens the dialog */
export function DeleteAccountButton(account: AccountToDelete) {
  return (
    <DeleteAccountDialog
      {...account}
      trigger={
        <SettingButton
          icon={TrashIcon}
          tone="danger"
          title="Delete account"
          sub="Removes your account and private to-dos for good"
        />
      }
    />
  );
}

/** Asks first, spelling out what goes. Opened by its `trigger`, or with `open` from a menu. */
export function DeleteAccountDialog({
  household,
  currentUserId,
  ...opening
}: AccountToDelete &
  Pick<ComponentProps<typeof ConfirmDialog>, "trigger" | "open" | "onOpenChange">) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return (
    <ConfirmDialog
      {...opening}
      title="Delete your account?"
      description={`${consequences(household, currentUserId)} This can't be undone.`}
      confirmLabel="Delete account"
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
  if (!household) return "This deletes your account and your private to-dos.";

  const me = household.members.find((member) => member.id === currentUserId);
  const successor = household.members.find((member) => member.id !== currentUserId);
  if (!successor) {
    return `This deletes your account, your private to-dos, and ${household.name} with its lists and chores.`;
  }
  const handover = me?.role === "owner" ? ` ${successor.name} becomes the owner.` : "";
  return `This deletes your account and your private to-dos. Lists and chores stay in ${household.name} without your name on them.${handover}`;
}
