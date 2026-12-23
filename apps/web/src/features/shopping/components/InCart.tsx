import { useState, type ReactNode } from "react";

import { CaretDownIcon } from "@/components/icons.ts";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "cn";

/**
 * Everything ticked, in one place under the
 * aisles instead of crossed out inside each of them. Folded to its 48px header by default, so it
 * costs one row however much is in the trolley, and the header says what went in last and who
 * ticked it. A tap opens it to untick something. The clear button shows only while it's open, or
 * once everything is ticked, so a stray thumb mid-shop can't clear the list.
 */
export function InCart({
  count,
  last,
  allTicked,
  children,
  action,
}: {
  /** Everything ticked, including ticks still settling in their aisle */
  count: number;
  /** The tick to show under the name (cartPreview): a housemate's latest, or off a trip your own */
  last: { name: string; by: string | null } | null;
  allTicked: boolean;
  /** The ticked rows, latest first */
  children: ReactNode;
  /** Clear N ticked, or Done shopping */
  action: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      render={<section aria-label="In cart" />}
      className="mt-3 overflow-clip rounded-[20px] bg-card shadow-card"
    >
      <h2>
        <CollapsibleTrigger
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
        </CollapsibleTrigger>
      </h2>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-240 ease-(--ease-in-out) data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <ul data-focus-zone className="border-t border-border">
          {children}
        </ul>
      </CollapsibleContent>
      {(open || allTicked) && <div className="border-t border-border px-3 pt-3 pb-3">{action}</div>}
    </Collapsible>
  );
}
