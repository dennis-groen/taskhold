import { SignOutIcon } from "@/components/icons.ts";
import { SettingButton } from "@/components/layout/SettingRow.tsx";

import { useSignOut } from "../auth.hooks.ts";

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
