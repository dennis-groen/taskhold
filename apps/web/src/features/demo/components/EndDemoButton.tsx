import { useNavigate } from "@tanstack/react-router";

import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { SignOutIcon } from "@/components/icons.ts";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { notify } from "@taskhold/core/lib/feedback.ts";

import { endDemo } from "@taskhold/core/features/demo/demo.api.ts";

export function EndDemoButton() {
  const navigate = useNavigate();
  return (
    <ConfirmDialog
      trigger={
        <SettingButton
          icon={SignOutIcon}
          tone="danger"
          title="End the demo"
          sub="Deletes this demo household now"
        />
      }
      title="End the demo?"
      description="The demo household, its lists, chores and to-dos are deleted now. You can start a fresh one from the sign-in page."
      confirmLabel="End demo"
      destructive
      onConfirm={async () => {
        await endDemo();
        await navigate({ to: "/" });
        notify("Demo ended", "Thanks for trying taskhold.");
      }}
    />
  );
}
