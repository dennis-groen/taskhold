import type { ComponentProps } from "react";

import { MemberMark } from "@/components/MemberMark.tsx";
import { Checkbox } from "@/components/ui/checkbox";

const LOOK = {
  chore: { area: "chores", variant: "ring" },
  todo: { area: "todos", variant: "box" },
} as const;

export function TaskTick({
  kind,
  soon = false,
  unsynced = false,
  doneBy,
  ...checkbox
}: Pick<
  ComponentProps<typeof Checkbox>,
  "aria-label" | "aria-labelledby" | "aria-describedby" | "checked"
> & {
  kind: keyof typeof LOOK;
  soon?: boolean;
  unsynced?: boolean;
  doneBy?: { name: string } | null;
  onCheckedChange: (checked: boolean) => void;
}) {
  const { area, variant } = LOOK[kind];
  return (
    <span data-area={area} className="grid w-15 shrink-0 place-items-center">
      <span className="relative grid size-11 place-items-center">
        <Checkbox
          variant={variant}
          className={soon ? "border-line-strong" : undefined}
          {...checkbox}
        />
        {(doneBy || unsynced) && (
          <MemberMark name={doneBy?.name} waiting={unsynced} className="bottom-1 left-1" />
        )}
      </span>
    </span>
  );
}
