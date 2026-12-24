import { useId, useState, type ReactNode } from "react";

import { CaretDownIcon } from "@/components/icons.ts";
import { Fold } from "@/components/layout/Fold.tsx";
import { cn } from "cn";

/**
 * The days gone by this week, folded under one row at the top of the week, so today stays in
 * reach. They can still be opened and changed.
 */
export function EarlierDays({
  planned,
  children,
}: {
  /** Lunches planned on those days */
  planned: number;
  /** The days' rows */
  children: ReactNode;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-border">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-t-[20px] px-5 py-2 text-left text-[0.9375rem] font-[650] text-muted-foreground outline-none transition-colors duration-150 ease-(--ease-out) hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/60"
      >
        Earlier this week
        <span className="flex shrink-0 items-center gap-2 text-[0.8125rem] tabular-nums">
          {planned === 0 ? "Nothing planned" : planned === 1 ? "1 lunch" : `${planned} lunches`}
          <CaretDownIcon
            aria-hidden
            weight="bold"
            className={cn(
              "size-4 transition-transform duration-240 ease-(--ease-in-out) motion-reduce:duration-0",
              open && "rotate-180",
            )}
          />
        </span>
      </button>
      <div id={panelId}>
        <Fold open={open} speed="slow">
          <ul aria-label="Earlier lunches" className="pb-1">
            {children}
          </ul>
        </Fold>
      </div>
    </div>
  );
}
