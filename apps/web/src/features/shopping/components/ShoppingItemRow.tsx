import { useId } from "react";

import { CameraIcon } from "@/components/icons.ts";
import { MemberMark } from "@/components/MemberMark.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Checkbox } from "@/components/ui/checkbox";
import { firstName, youOrFirstName } from "@/lib/shared-with.ts";
import { cn } from "cn";

import type { ShoppingItem } from "../shopping.api.ts";
import { addedByOther } from "../shopping-items.ts";

/**
 * One item. The round tick on the right, under the thumb, ticks it off; tapping the name or the
 * amount opens the sheet to change either, or remove the item. A row is one 44px line, or
 * two for a long name, so it can be read whole in the shop: an item a
 * housemate added carries their small avatar after its name, one with a photo a camera that opens
 * it, and a ticked item says who ticked it just before the tick, with a dot in their colour.
 */
export function ShoppingItemRow({
  item,
  viewerId,
  settling = false,
  unsynced = false,
  isNew = false,
  showAddedBy,
  onToggle,
  onEdit,
  onShowPhoto,
}: {
  item: ShoppingItem;
  /** Just ticked or unticked here, and held in place for a moment (see useSettlingItems) */
  settling?: boolean;
  viewerId: string;
  /** Its tick is saved on this phone and waiting to sync */
  unsynced?: boolean;
  /** A housemate added it after you left for the shop (newSinceTrip) */
  isNew?: boolean;
  /** The avatar of who added it (showsAddedBy); screen readers hear it either way */
  showAddedBy: boolean;
  onToggle: (checked: boolean) => void;
  /** Opens the sheet to change the amount, fix the name, or remove the item */
  onEdit: () => void;
  /** Opens its photo full screen */
  onShowPhoto: () => void;
}) {
  const nameId = useId();
  const byId = useId();
  const { tickedBy, addedBy, byline } = whoDidIt(item, viewerId, {
    unsynced,
    isNew,
    showAddedBy,
  });

  return (
    <li
      data-settling={settling ? (item.checked ? "checked" : "open") : undefined}
      data-item-id={item.id}
      data-new={isNew || undefined}
      // pl-4 lines item text up with the aisle's label; pr-[7px] puts the 26px tick circle (9px
      // inside its 44px target) 16px from the card's edge. In left-handed mode, text starts at
      // 7 + 44 + 4 = 55px from left. The hairline lets taps through, or it takes 1px of the 44.
      className="relative flex min-h-11 items-center gap-1 pr-[7px] pl-4 ticks-left:flex-row-reverse ticks-left:pr-4 ticks-left:pl-[7px] before:pointer-events-none before:absolute before:top-0 before:right-0 before:left-4 before:h-px before:bg-border first:before:hidden ticks-left:before:left-[55px]"
    >
      {/* The name's button reaches across the row up to the tick (its ::after), so the amount and
          the space between open the sheet too; the camera sits above it, right after the name */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 self-stretch">
        <button
          type="button"
          onClick={onEdit}
          aria-haspopup="dialog"
          aria-label={`Edit ${item.name}${item.quantity ? `, ${item.quantity}` : ""}`}
          className="flex min-w-0 items-center self-stretch py-2.5 text-left outline-none transition-opacity duration-150 after:absolute after:inset-y-0 after:right-[47px] after:left-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/80 focus-visible:after:ring-inset active:opacity-60 ticks-left:after:right-0 ticks-left:after:left-[47px]"
        >
          <ItemName item={item} nameId={nameId} addedBy={addedBy} isNew={isNew} />
        </button>
        {item.photoId && <PhotoMark name={item.name} checked={item.checked} onShow={onShowPhoto} />}
        <span aria-hidden className="flex-1" />
        {item.quantity && (
          <span
            aria-hidden
            className={cn(
              "max-w-32 shrink-0 truncate text-[0.9375rem] font-semibold tabular-nums",
              item.checked ? "text-muted-foreground/70" : "text-muted-foreground",
            )}
          >
            {item.quantity}
          </span>
        )}
      </div>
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
    <span className="flex min-w-0 items-center gap-2">
      <span
        id={nameId}
        className="line-clamp-2 min-w-0 text-[1.0625rem] leading-6 font-medium wrap-anywhere"
      >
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

/**
 * The item has a photo: a small camera right after its name, which opens it full screen. Its
 * target is 44px, drawn into the row's gap so the row keeps its line.
 */
function PhotoMark({
  name,
  checked,
  onShow,
}: {
  name: string;
  checked: boolean;
  onShow: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onShow}
      aria-haspopup="dialog"
      aria-label={`Photo of ${name}`}
      className={cn(
        "relative -mx-3 grid size-11 shrink-0 place-items-center rounded-full outline-none transition-[scale,opacity] duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:scale-90 motion-reduce:active:scale-100",
        checked ? "text-muted-foreground/60" : "text-muted-foreground",
      )}
    >
      <CameraIcon aria-hidden weight="bold" className="size-[1.125rem]" />
    </button>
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
  { unsynced, isNew, showAddedBy }: { unsynced: boolean; isNew: boolean; showAddedBy: boolean },
): {
  tickedBy: string | null;
  addedBy: ShoppingItem["addedBy"];
  byline: string | null;
} {
  const photo = item.photoId ? "Has a photo" : null;
  if (item.checked) {
    if (!item.checkedBy) return { tickedBy: null, addedBy: null, byline: photo };
    const tickedBy = youOrFirstName(item.checkedBy, viewerId);
    const by = youOrFirstName(item.checkedBy, viewerId, { midSentence: true });
    const ticked = `Ticked by ${by}${unsynced ? ", not synced yet" : ""}`;
    return { tickedBy, addedBy: null, byline: sentences(ticked, photo) };
  }
  const added = addedByOther(item, viewerId);
  const byline = sentences(isNew ? "New since you left" : null, added, photo);
  return { tickedBy: null, addedBy: added && showAddedBy ? item.addedBy : null, byline };
}

/** "New since you left. Added by Sam. Has a photo", leaving out what doesn't apply */
function sentences(...parts: (string | null)[]): string | null {
  return parts.filter(Boolean).join(". ") || null;
}
