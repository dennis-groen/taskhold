import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { DevicesIcon } from "@/components/icons.ts";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { notify } from "@/lib/feedback.ts";

import { signOutElsewhere } from "../auth.api.ts";
import { m } from "@/paraglide/messages.js";

/** For a lost phone: ends every session of the person except this one */
export function SignOutElsewhereButton() {
  return (
    <ConfirmDialog
      trigger={
        <SettingButton
          icon={DevicesIcon}
          tone="plain"
          title={m.auth_sign_out_elsewhere()}
          sub={m.auth_sign_out_elsewhere_sub()}
        />
      }
      title={m.auth_sign_out_elsewhere_title()}
      description={m.auth_sign_out_elsewhere_description()}
      confirmLabel={m.auth_sign_out_elsewhere_confirm()}
      onConfirm={async () => {
        const ended = await signOutElsewhere();
        notify(
          ended === 0
            ? m.auth_signed_in_nowhere_else()
            : m.auth_signed_out_elsewhere({ count: ended }),
        );
      }}
    />
  );
}
