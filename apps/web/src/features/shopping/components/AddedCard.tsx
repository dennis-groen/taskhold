import type { ReactNode } from "react";

import { CheckCircleIcon } from "@/components/icons.ts";

import { DockCard } from "./DockCard.tsx";

export function AddedCard({
  name,
  to,
  show,
}: {
  name: string;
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
