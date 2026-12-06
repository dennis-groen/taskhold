import { useNavigate } from "@tanstack/react-router";

import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { SignOutIcon } from "@/components/icons.ts";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { notify } from "@/lib/feedback.ts";

import { endDemo } from "../demo.api.ts";
import { m } from "@/paraglide/messages.js";

/** In place of Leave and Delete account in the demo: deletes it now and goes back to sign-in */
export function EndDemoButton() {
  const navigate = useNavigate();
  return (
    <ConfirmDialog
      trigger={
        <SettingButton
          icon={SignOutIcon}
          tone="danger"
          title={m.demo_end()}
          sub={m.demo_end_sub()}
        />
      }
      title={m.demo_end_title()}
      description={m.demo_end_description()}
      confirmLabel={m.demo_end_confirm()}
      destructive
      onConfirm={async () => {
        await endDemo();
        await navigate({ to: "/" });
        notify(m.demo_ended(), m.demo_thanks());
      }}
    />
  );
}
