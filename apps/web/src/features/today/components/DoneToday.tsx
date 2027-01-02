import { useId, useState, type ReactNode } from "react";

import { CaretDownIcon } from "@/components/icons.ts";
import { Fold } from "@/components/layout/Fold.tsx";
import { cn } from "cn";

export function DoneToday({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rowsId = useId();
  return (
    <section aria-label="Done today" className="mt-4 card-group">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={rowsId}
          onClick={() => setOpen(!open)}
          data-done-today-trigger
          className="flex min-h-13 w-full items-center gap-2.5 rounded-[20px] px-4 text-left text-muted-foreground outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/60"
        >
          <span className="flex-1 font-[550]">Done today</span>
          <span className="text-[0.8125rem] font-semibold tabular-nums">{count}</span>
          <CaretDownIcon
            aria-hidden
            weight="bold"
            className={cn(
              "size-3.5 shrink-0 transition-transform duration-240 ease-(--ease-in-out) motion-reduce:duration-0",
              open && "rotate-180",
            )}
          />
        </button>
      </h2>
      <Fold open={open} speed="slow">
        <ul id={rowsId} data-focus-zone className="border-t border-border">
          {children}
        </ul>
      </Fold>
    </section>
  );
}
