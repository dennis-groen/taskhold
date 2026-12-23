import { useNavigate } from "@tanstack/react-router";

import { UserPlusIcon } from "@/components/icons.ts";
import { SettingButton } from "@/components/layout/SettingRow.tsx";

import type { Household } from "../households.api.ts";
import { canShare, useInvite } from "../invite.hooks.ts";

/**
 * Under the only person in a household: sends the invite link without a page in between. Where the
 * browser blocks copying, opens the invite page, which shows the code.
 */
export function ShareInviteRow({ household }: { household: Household }) {
  "use no memo";
  const navigate = useNavigate();
  const { copied, share, copy } = useInvite(household);
  const send = async () => {
    if (canShare) await share();
    else if (!(await copy("link"))) await navigate({ to: "/invite" });
  };
  return (
    <SettingButton
      icon={UserPlusIcon}
      title={canShare ? "Share an invite link" : "Copy an invite link"}
      liveSub
      sub={copied ? "Link copied" : "It's just you so far. Whoever opens it can join."}
      onClick={() => void send()}
    />
  );
}
