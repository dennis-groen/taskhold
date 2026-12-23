import { useId, type ReactNode } from "react";

import type { Category } from "../categories.ts";

/**
 * One aisle on the list's single card. Its
 * label is a slim band that sticks under the list's header while you scroll through the aisle, so
 * you always know where you are without every aisle spending a card and a 48px header. Only items
 * still to get are here (and ticks still settling): ticked ones fold away to In cart, and an aisle
 * with nothing left folds away with them (`data-settle-group`, see useSettlingItems).
 *
 * The label lines up with the item names (16px in, 55px left-handed) and says how many are left
 * in words beside the name, away from the amounts and ticks. It stops sticking on a short viewport
 * (landscape, large text, zoom), where header, label and dock would leave too little list.
 */
export function AisleGroup({
  category,
  left,
  children,
}: {
  /** Null for a plain list, or one with a single aisle: no label, the header says enough */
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
    // overflow-clip, not hidden: it folds the group when it leaves without becoming a scroller,
    // which would stop the label sticking. A div, not a section: eight aisles shouldn't be eight
    // landmarks; heading navigation walks them.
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
