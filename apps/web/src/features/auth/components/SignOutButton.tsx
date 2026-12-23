import { SignOutIcon } from "@/components/icons.ts";
import { SettingButton } from "@/components/layout/SettingRow.tsx";

import { useSignOut } from "../auth.hooks.ts";

/** A settings row: signs out here, and forgets this person's data on the device */
export function SignOutButton() {
  const { signingOut, signOut } = useSignOut();
  return (
    <SettingButton
      icon={SignOutIcon}
      tone="plain"
      title="Sign out"
      sub={signingOut ? "Signing out…" : "Just this device"}
      disabled={signingOut}
      onClick={signOut}
    />
  );
}
