import { useId } from "react";

import { MemberMark } from "@/components/MemberMark.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Checkbox } from "@/components/ui/checkbox";
import { firstName, youOrFirstName } from "@/lib/shared-with.ts";
import { cn } from "cn";

import type { ShoppingItem } from "../shopping.api.ts";
import { addedByOther } from "../shopping-items.ts";

/**
 * One item. The round tick on the right, under the thumb, ticks it off; tapping the name or the
 * amount opens the sheet to change either, or remove the item. Each row is one line: an item a
 * housemate added carries their small avatar after its name, and a ticked item says
 * who ticked it just before the tick, with a dot in their colour.
 */
export function ShoppingItemRow({
  item,
  viewerId,
  settling = false,
  unsynced = false,
  isNew = false,
  onToggle,
  onEdit,
}: {
  item: ShoppingItem;
  /** Just ticked or unticked here, and held in place for a moment (see useSettlingItems) */
  settling?: boolean;
  viewerId: string;
  /** Its tick is saved on this phone and waiting to sync */
  unsynced?: boolean;
  /** A housemate added it after you left for the shop (newSinceTrip) */
  isNew?: boolean;
  onToggle: (checked: boolean) => void;
  /** Opens the sheet to change the amount, fix the name, or remove the item */
  onEdit: () => void;
}) {
  const nameId = useId();
  const byId = useId();
  const { tickedBy, addedBy, byline } = whoDidIt(item, viewerId, { unsynced, isNew });

  return (
    <li
      data-settling={settling ? (item.checked ? "checked" : "open") : undefined}
      data-new={isNew || undefined}
      // Inside a category card: pl-4 lines item text up with the header's icon chip; pr-[7px]
      // puts the 26px tick circle (9px inside its 44px target) 16px from the card's edge, flush
      // with the header count. In left-handed mode, text starts at 7 + 44 + 4 = 55px from left.
      className="relative flex min-h-12 items-center gap-1 pr-[7px] pl-4 ticks-left:flex-row-reverse ticks-left:pr-4 ticks-left:pl-[7px] before:absolute before:top-0 before:right-0 before:left-4 before:h-px before:bg-border first:before:hidden ticks-left:before:left-[55px]"
    >
      <button
        type="button"
        onClick={onEdit}
        aria-haspopup="dialog"
        aria-label={`Edit ${item.name}${item.quantity ? `, ${item.quantity}` : ""}`}
        className="flex min-w-0 flex-1 items-center gap-2.5 self-stretch rounded-lg py-2.5 text-left outline-none transition-opacity duration-150 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:opacity-60"
      >
        <ItemName item={item} nameId={nameId} addedBy={addedBy} isNew={isNew} />
        {item.quantity && (
          <span
            className={cn(
              "max-w-32 shrink-0 truncate text-[0.9375rem] font-semibold tabular-nums",
              item.checked ? "text-muted-foreground/70" : "text-muted-foreground",
            )}
          >
            {item.quantity}
          </span>
        )}
      </button>
      {tickedBy && (
        <span
          aria-hidden
          className="shrink-0 pl-1 text-xs font-semibold text-muted-foreground transition-opacity duration-200 ease-(--ease-out) starting:opacity-0"
        >
          {tickedBy}
        </span>
      )}
      <span id={byId} className="sr-only">
        {byline}
      </span>
      <span className="relative grid size-11 shrink-0 place-items-center">
        <Checkbox
          // Base UI's checkbox is a span, which the surrounding label doesn't name
          aria-labelledby={nameId}
          aria-describedby={byline ? byId : undefined}
          checked={item.checked}
          onCheckedChange={(checked) => onToggle(checked)}
          variant="tick"
        />
        {item.checked && item.checkedBy && (
          <MemberMark name={item.checkedBy.name} waiting={unsynced} />
        )}
      </span>
    </li>
  );
}

/** The name, struck through once ticked, then whether it's New and who added it */
function ItemName({
  item,
  nameId,
  addedBy,
  isNew,
}: {
  item: ShoppingItem;
  nameId: string;
  addedBy: ShoppingItem["addedBy"];
  isNew: boolean;
}) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span id={nameId} className="min-w-0 truncate text-[1.0625rem] font-medium">
        <span className="tick-label" data-done={item.checked || undefined}>
          {item.name}
        </span>
      </span>
      {isNew && <NewMark />}
      {addedBy && <AddedByMark name={addedBy.name} />}
    </span>
  );
}

/**
 * Who added it, when it wasn't you: their avatar, small, after the name, so the row stays one line
 * in the aisle. The row's byline says it in words for screen readers, and the edit sheet in full.
 */
function AddedByMark({ name }: { name: string }) {
  return (
    <span aria-hidden title={`Added by ${firstName(name)}`} className="shrink-0 -translate-y-px">
      <UserAvatar name={name} image={null} size="sm" className="data-[size=sm]:size-5" />
    </span>
  );
}

/** Added since you left for the shop, so you don't walk past it */
function NewMark() {
  return (
    <span
      aria-hidden
      className="h-5 shrink-0 rounded-full bg-area-tint px-2 text-[0.6875rem] leading-5 font-[750] text-area-fg ring-1 ring-area-fg/25 ring-inset"
    >
      New
    </span>
  );
}

/**
 * Who ticked it, said beside the tick; who added it, marked after the name only when it wasn't
 * you; and the sentence a screen reader hears for either.
 */
function whoDidIt(
  item: ShoppingItem,
  viewerId: string,
  { unsynced, isNew }: { unsynced: boolean; isNew: boolean },
): {
  tickedBy: string | null;
  addedBy: ShoppingItem["addedBy"];
  byline: string | null;
} {
  if (item.checked) {
    if (!item.checkedBy) return { tickedBy: null, addedBy: null, byline: null };
    const tickedBy = youOrFirstName(item.checkedBy, viewerId);
    const by = youOrFirstName(item.checkedBy, viewerId, { midSentence: true });
    const byline = `Ticked by ${by}${unsynced ? ", not synced yet" : ""}`;
    return { tickedBy, addedBy: null, byline };
  }
  const added = addedByOther(item, viewerId);
  const byline = isNew ? `New since you left${added ? `, ${added.toLowerCase()}` : ""}` : added;
  return { tickedBy: null, addedBy: added ? item.addedBy : null, byline };
}
