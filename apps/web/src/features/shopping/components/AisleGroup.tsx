import { useId, type ReactNode } from "react";

import type { Category } from "@taskhold/core/features/shopping/categories.ts";

export function AisleGroup({
  category,
  left,
  children,
}: {
  category: Category | null;
  left: number;
  children: ReactNode;
}) {
  const labelId = useId();

  if (category === null) {
    return (
      <div data-settle-group className="overflow-clip">
        <ul aria-label="To buy">{children}</ul>
      </div>
    );
  }

  return (
    <div data-settle-group className="overflow-clip">
      <h2
        id={labelId}
        data-aisle-label
        className="sticky top-(--compact-header-bottom,0px) z-10 flex min-h-8 items-baseline gap-1.5 border-y border-border bg-[color-mix(in_srgb,var(--muted)_60%,var(--card))] px-4 py-1.5 text-sm leading-5 [@media(max-height:31.25rem)]:static ticks-left:pl-[55px]"
      >
        <span className="font-[750]">{category}</span>
        <span aria-hidden className="font-medium text-muted-foreground tabular-nums">
          · {left} left
        </span>
        <span className="sr-only">, {left} to get</span>
      </h2>
      <ul aria-labelledby={labelId}>{children}</ul>
    </div>
  );
}
