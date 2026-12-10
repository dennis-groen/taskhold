import { useLayoutEffect, useRef, useState } from "react";

import { ArrowDownIcon, ArrowUpIcon } from "@/components/icons.ts";
import { SheetContent, SheetHeader } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "cn";

import { isUsualOrder, moveAisle } from "../aisles.ts";
import { CATEGORIES, type Category } from "../categories.ts";
import { CATEGORY_ICONS } from "../category-icons.ts";

/**
 * Puts a list's aisles in the order its shop has them, with an up and a down button on each, so it
 * works one-handed and with a screen reader. Nothing changes until Save; the list then shows its
 * cards in that order, for everyone.
 */
export function AisleOrderSheet({
  open,
  onOpenChange,
  listName,
  order,
  waiting,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listName: string;
  /** The list's aisles as they are now */
  order: readonly Category[];
  /** How many items each aisle has waiting on the list, so the ones that matter today stand out */
  waiting: ReadonlyMap<Category, number>;
  onSave: (order: readonly Category[]) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-h-[92dvh]">
        <SheetHeader>
          <DrawerTitle>Sort aisles</DrawerTitle>
          <DrawerDescription>
            Put them in the order you walk through the shop for {listName}. Everyone sees this list
            in the new order; your other lists keep theirs.
          </DrawerDescription>
        </SheetHeader>
        {/* Mounted only while open, so it starts from the list's order each time */}
        {open && (
          <OrderForm
            order={order}
            waiting={waiting}
            onSave={(next) => {
              onSave(next);
              onOpenChange(false);
            }}
          />
        )}
      </SheetContent>
    </Drawer>
  );
}

type Move = { aisle: Category; by: -1 | 1 };

function OrderForm({
  order,
  waiting,
  onSave,
}: {
  order: readonly Category[];
  waiting: ReadonlyMap<Category, number>;
  onSave: (order: readonly Category[]) => void;
}) {
  const [draft, setDraft] = useState(order);
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const usual = isUsualOrder(draft);

  // Keeps focus on the button that moved the aisle, so pressing it again moves it further. At
  // either end that button is disabled, so focus goes to the other one.
  useLayoutEffect(() => {
    if (!lastMove) return;
    const row = listRef.current?.querySelector(`[data-aisle="${lastMove.aisle}"]`);
    const same = row?.querySelector<HTMLButtonElement>(`[data-by="${lastMove.by}"]`);
    const other = row?.querySelector<HTMLButtonElement>(`[data-by="${-lastMove.by}"]`);
    (same?.disabled ? other : same)?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }, [lastMove]);

  function move(aisle: Category, by: -1 | 1) {
    setDraft(moveAisle(draft, aisle, by));
    setLastMove({ aisle, by });
  }

  const moved =
    lastMove && `${lastMove.aisle}, ${draft.indexOf(lastMove.aisle) + 1} of ${draft.length}`;

  return (
    <div className="flex min-h-0 flex-col">
      <ol ref={listRef} className="min-h-0 overflow-y-auto overscroll-contain px-5 pt-3 pb-2">
        {draft.map((aisle, index) => (
          <AisleRow
            key={aisle}
            aisle={aisle}
            position={index + 1}
            waiting={waiting.get(aisle) ?? 0}
            first={index === 0}
            last={index === draft.length - 1}
            onMove={(by) => move(aisle, by)}
          />
        ))}
      </ol>
      <p aria-live="polite" className="sr-only">
        {moved}
      </p>
      <div className="flex flex-col gap-2 border-t border-border/60 px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <Button type="button" size="xl" onClick={() => onSave(draft)}>
          Save order
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="lg"
          disabled={usual}
          onClick={() => {
            setDraft(CATEGORIES);
            setLastMove(null);
          }}
        >
          {usual ? "This is the usual order" : "Back to the usual order"}
        </Button>
      </div>
    </div>
  );
}

function AisleRow({
  aisle,
  position,
  waiting,
  first,
  last,
  onMove,
}: {
  aisle: Category;
  position: number;
  waiting: number;
  first: boolean;
  last: boolean;
  onMove: (by: -1 | 1) => void;
}) {
  const AisleIcon = CATEGORY_ICONS[aisle];
  const button =
    "grid size-11 shrink-0 place-items-center rounded-full text-foreground outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:scale-[0.92] active:bg-muted disabled:text-muted-foreground/40 disabled:hover:bg-transparent motion-reduce:active:scale-100";

  return (
    <li
      data-aisle={aisle}
      className="flex min-h-13 items-center gap-3 border-b border-border/50 py-1 last:border-b-0"
    >
      <span className="w-5 shrink-0 text-right text-[0.8125rem] font-semibold text-muted-foreground tabular-nums">
        {position}
      </span>
      <span
        aria-hidden
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-[10px]",
          waiting > 0 ? "bg-area-tint text-area-fg" : "bg-muted text-muted-foreground",
        )}
      >
        <AisleIcon weight="bold" className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-semibold">{aisle}</span>
        {waiting > 0 && (
          <span className="block text-xs text-muted-foreground">{waiting} to get</span>
        )}
      </span>
      <span className="flex shrink-0 items-center">
        <button
          type="button"
          data-by={-1}
          aria-label={`Move ${aisle} up`}
          disabled={first}
          onClick={() => onMove(-1)}
          className={button}
        >
          <ArrowUpIcon weight="bold" className="size-5" />
        </button>
        <button
          type="button"
          data-by={1}
          aria-label={`Move ${aisle} down`}
          disabled={last}
          onClick={() => onMove(1)}
          className={button}
        >
          <ArrowDownIcon weight="bold" className="size-5" />
        </button>
      </span>
    </li>
  );
}
