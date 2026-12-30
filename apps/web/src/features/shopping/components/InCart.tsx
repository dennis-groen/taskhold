import { useId, useState, type ReactNode } from "react";

import { CaretDownIcon } from "@/components/icons.ts";
import { Fold } from "@/components/layout/Fold.tsx";
import { cn } from "cn";

export function InCart({
  count,
  last,
  allTicked,
  children,
  action,
}: {
  count: number;
  last: { name: string; by: string | null } | null;
  allTicked: boolean;
  children: ReactNode;
  action: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rowsId = useId();
  return (
    <section aria-label="In cart" className="mt-3 overflow-clip rounded-[20px] bg-card shadow-card">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={rowsId}
          onClick={() => setOpen(!open)}
          data-in-cart-trigger
          className="flex min-h-12 w-full items-center gap-2.5 px-4 py-1.5 text-left outline-none transition-colors duration-150 ease-(--ease-out) hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/60"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[0.9375rem] leading-5 font-[750]">
              In cart{" "}
              <span className="font-medium text-muted-foreground tabular-nums">· {count}</span>
              <span className="sr-only"> items{open ? "" : ", open to untick or clear"}</span>
            </span>
            {last && !open && (
              <span className="block truncate text-[0.8125rem] leading-5 text-muted-foreground">
                Last in: {last.name}
                {last.by && ` (${last.by})`}
              </span>
            )}
          </span>
          <CaretDownIcon
            aria-hidden
            weight="bold"
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform duration-240 ease-(--ease-in-out) motion-reduce:duration-0",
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
      {(open || allTicked) && <div className="border-t border-border px-3 pt-3 pb-3">{action}</div>}
    </section>
  );
}
