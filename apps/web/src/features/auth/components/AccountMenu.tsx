import { useState } from "react";

import { SignOutIcon, TrashIcon } from "@/components/icons.ts";
import { MoreMenu } from "@/components/MoreMenu.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";

import { useSignOut } from "../auth.hooks.ts";
import { DeleteAccountDialog } from "./DeleteAccountButton.tsx";

/**
 * Who's signed in, for pages outside a household, which have no Account page: a face that opens
 * their name and address, Sign out and Delete account.
 */
export function AccountMenu({
  user,
}: {
  user: { id: string; name: string; email: string; image: string | null };
}) {
  const { signingOut, signOut } = useSignOut();
  const [deleting, setDeleting] = useState(false);
  return (
    <>
      <MoreMenu
        onSlab
        label={`Account, ${user.name}`}
        face={<UserAvatar name={user.name} image={user.image} />}
        heading={
          <>
            <b className="block truncate text-[0.9375rem] font-[700] text-foreground">
              {user.name}
            </b>
            <span className="block truncate text-sm font-normal">{user.email}</span>
          </>
        }
        items={[
          {
            group: "open",
            label: "Sign out",
            icon: SignOutIcon,
            disabled: signingOut,
            onSelect: signOut,
          },
          {
            group: "danger",
            label: "Delete account",
            icon: TrashIcon,
            opensDialog: true,
            onSelect: () => setDeleting(true),
          },
        ]}
      />
      <DeleteAccountDialog
        household={null}
        currentUserId={user.id}
        open={deleting}
        onOpenChange={setDeleting}
      />
    </>
  );
}
