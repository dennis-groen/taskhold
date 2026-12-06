import { useRouter } from "@tanstack/react-router";

import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { ArrowsClockwiseIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";

import { regenerateInviteCode } from "../households.api.ts";
import { m } from "@/paraglide/messages.js";

export function NewInviteCodeButton({ onReplaced }: { onReplaced: () => void }) {
  const router = useRouter();

  return (
    <ConfirmDialog
      trigger={
        <Button
          variant="ghost"
          size="sm"
          className="-my-2 -mr-2 min-h-11 font-[750] text-area-fg hover:text-area-fg"
        >
          <ArrowsClockwiseIcon weight="bold" />
          {m.households_new_code()}
        </Button>
      }
      title={m.households_new_code_title()}
      description={m.households_new_code_description()}
      confirmLabel={m.households_new_code_confirm()}
      onConfirm={async () => {
        await regenerateInviteCode();
        await router.invalidate();
        onReplaced();
      }}
    />
  );
}
