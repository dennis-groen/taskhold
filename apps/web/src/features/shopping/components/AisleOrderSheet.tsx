import { useLayoutEffect, useRef, useState } from "react";

import { ArrowDownIcon, ArrowLineUpIcon, ArrowUpIcon, BasketIcon } from "@/components/icons.ts";
import { Sheet, SheetContent, SheetEyebrow, SheetHeader } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "cn";

import { isUsualOrder, moveAisle } from "../aisles.ts";
import { CATEGORIES, type Category } from "../categories.ts";
import { CATEGORY_ICONS } from "../category-icons.ts";

/**
 * Puts a list's aisles in the order its shop has them: to the top in one tap, or up and down a
 * place, so it works one-handed and with a screen reader. Nothing changes until Save; the list
 * then shows its cards in that order, for everyone.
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
  // A fresh form each time it opens, so it starts from the list's order. Kept while it slides
  // away, so it doesn't go blank on the way out.
  const [opened, setOpened] = useState({ open, times: 0 });
  if (opened.open !== open) setOpened({ open, times: opened.times + (open ? 1 : 0) });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-h-[94dvh]">
        <OrderForm
          key={opened.times}
          listName={listName}
          order={order}
          waiting={waiting}
          onSave={(next) => {
            onSave(next);
            onOpenChange(false);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}

type Move = { aisle: Category; by: -1 | 1 | "top" };

function OrderForm({
  listName,
  order,
  waiting,
  onSave,
}: {
  listName: string;
  order: readonly Category[];
  waiting: ReadonlyMap<Category, number>;
  onSave: (order: readonly Category[]) => void;
}) {
  const [draft, setDraft] = useState(order);
  const [lastMove, setLastMove] = useState<Move | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const usual = isUsualOrder(draft);

  // Keeps focus on the button that moved the aisle, so pressing it again moves it further. Once
  // that button is disabled (at the top, or the bottom), focus goes to the one beside it.
  useLayoutEffect(() => {
    if (!lastMove) return;
    const row = listRef.current?.querySelector(`[data-aisle="${lastMove.aisle}"]`);
    const buttons = [...(row?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const same = buttons.find((button) => button.dataset.by === String(lastMove.by));
    (same?.disabled ? buttons.find((button) => !button.disabled) : same)?.focus({
      preventScroll: true,
    });
    row?.scrollIntoView({ block: "nearest" });
  }, [lastMove]);

  function move(aisle: Category, by: Move["by"]) {
    setDraft(moveAisle(draft, aisle, by));
    setLastMove({ aisle, by });
  }

  const moved =
    lastMove && `${lastMove.aisle}, ${draft.indexOf(lastMove.aisle) + 1} of ${draft.length}`;

  return (
    <div className="flex min-h-0 flex-col">
      <SheetEyebrow icon={BasketIcon}>{listName}</SheetEyebrow>
      <SheetHeader className="pt-1 pb-1">
        <DrawerTitle>Sort aisles</DrawerTitle>
        <DrawerDescription>
          In the order you walk through the shop. Only {listName} changes, for everyone.
        </DrawerDescription>
      </SheetHeader>
      <ol ref={listRef} className="min-h-0 overflow-y-auto overscroll-contain px-3 pt-1 pb-2">
        {draft.map((aisle, index) => (
          <AisleRow
            key={aisle}
            aisle={aisle}
            position={index + 1}
            waiting={waiting.get(aisle) ?? 0}
            first={index === 0}
            last={index === draft.length - 1}
            justMoved={lastMove?.aisle === aisle}
            onMove={(by) => move(aisle, by)}
          />
        ))}
      </ol>
      <p aria-live="polite" className="sr-only">
        {moved}
      </p>
      <div className="flex items-center gap-2 border-t border-border/60 px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        {!usual && (
          <Button
            type="button"
            variant="ghost"
            size="xl"
            className="text-muted-foreground"
            onClick={() => {
              setDraft(CATEGORIES);
              setLastMove(null);
            }}
          >
            Usual order
          </Button>
        )}
        <Button type="button" size="xl" className="flex-1" onClick={() => onSave(draft)}>
          Save order
        </Button>
      </div>
    </div>
  );
}

const MOVE_BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-full text-foreground outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:scale-[0.92] active:bg-muted disabled:text-muted-foreground/35 disabled:hover:bg-transparent motion-reduce:active:scale-100";

function AisleRow({
  aisle,
  position,
  waiting,
  first,
  last,
  justMoved,
  onMove,
}: {
  aisle: Category;
  position: number;
  waiting: number;
  first: boolean;
  last: boolean;
  /** The last one moved, lit so the eye can follow it */
  justMoved: boolean;
  onMove: (by: -1 | 1 | "top") => void;
}) {
  const AisleIcon = CATEGORY_ICONS[aisle];
  const buttons = [
    { by: -1, label: `Move ${aisle} up`, icon: ArrowUpIcon, disabled: first },
    { by: 1, label: `Move ${aisle} down`, icon: ArrowDownIcon, disabled: last },
  ] as const;

  return (
    <li
      data-aisle={aisle}
      className={cn(
        "flex min-h-12 items-center gap-2.5 rounded-2xl py-0.5 pl-2 transition-colors duration-300 ease-(--ease-out) motion-reduce:transition-none",
        justMoved && "bg-area-tint/60",
      )}
    >
      <span className="w-4 shrink-0 text-right text-[0.8125rem] font-semibold text-muted-foreground tabular-nums">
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
        <span className="block truncate text-[0.9375rem] leading-tight font-semibold">{aisle}</span>
        {waiting > 0 && (
          <span className="block text-xs leading-tight text-muted-foreground">
            {waiting} to get
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center">
        {/* Set apart, and only where it saves taps, so a slip off ↑ doesn't throw an aisle to the top */}
        {position > 2 ? (
          <button
            type="button"
            data-by="top"
            aria-label={`Move ${aisle} to the top`}
            onClick={() => onMove("top")}
            className={cn(
              MOVE_BUTTON,
              "relative mr-2 size-9 text-muted-foreground ring-1 ring-border ring-inset after:absolute after:-inset-1",
            )}
          >
            <ArrowLineUpIcon weight="bold" className="size-4" />
          </button>
        ) : (
          <span aria-hidden className="mr-2 size-9" />
        )}
        {buttons.map(({ by, label, icon: Icon, disabled }) => (
          <button
            key={by}
            type="button"
            data-by={by}
            aria-label={label}
            disabled={disabled}
            onClick={() => onMove(by)}
            className={MOVE_BUTTON}
          >
            <Icon weight="bold" className="size-5" />
          </button>
        ))}
      </span>
    </li>
  );
}
