import type { ReactNode } from "react";

import { CheckCircleIcon } from "@/components/icons.ts";

import { DockCard } from "./DockCard.tsx";

/**
 * Says for a moment where something just added went, when its row is out of sight: "Added Shampoo to
 * Personal care", with `show` to go there. In the dock rather than a toast, which would cover the
 * field for the next one.
 */
export function AddedCard({
  name,
  to,
  show,
}: {
  name: string;
  /** The aisle, or on the overview the list */
  to: string | null;
  show: ReactNode;
}) {
  return (
    <DockCard className="flex items-center gap-2 py-1">
      <CheckCircleIcon aria-hidden weight="fill" className="size-4 shrink-0 text-area-fg" />
      <output className="min-w-0 flex-1 wrap-anywhere">
        Added <b className="font-[650]">{name}</b>
        {to && ` to ${to}`}
      </output>
      {show}
    </DockCard>
  );
}
