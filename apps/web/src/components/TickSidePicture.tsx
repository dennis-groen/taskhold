import { CheckIcon } from "@/components/icons.ts";
import type { TickSide } from "@/lib/tick-side.ts";
import { cn } from "cn";

/** Three things on a shopping list with their ticks on this side, the first one ticked off */
export function TickSidePicture({ side }: { side: TickSide }) {
  return (
    <span className="block bg-canvas p-2.5">
      <span className="flex flex-col divide-y divide-border rounded-[10px] bg-card px-2.5 ring-1 ring-border">
        {["Milk", "Bread", "Apples"].map((name, index) => (
          <span
            key={name}
            className={cn(
              "flex h-8 items-center gap-2 text-[0.8125rem] font-medium",
              side === "right" && "flex-row-reverse justify-between",
            )}
          >
            <span
              className={cn(
                "grid size-4 shrink-0 place-items-center rounded-full",
                index === 0
                  ? "bg-(--shop-tab) text-(--shop-tab-on)"
                  : "border-2 border-line-strong",
              )}
            >
              {index === 0 && <CheckIcon weight="bold" className="size-2.5" />}
            </span>
            <span
              className={cn(
                "translate-y-px truncate",
                index === 0 && "text-muted-foreground line-through",
              )}
            >
              {name}
            </span>
          </span>
        ))}
      </span>
    </span>
  );
}
