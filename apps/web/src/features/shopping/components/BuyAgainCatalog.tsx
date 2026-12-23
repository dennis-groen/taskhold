import type { ReactNode } from "react";

import {
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  CheckIcon,
  ClockIcon,
} from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

import type { BuyAgainCatalog as CatalogData, BuyAgainCatalogItem } from "../buy-again.ts";
import type { BulkUndo } from "../buy-again-sheet.ts";
import type { Category } from "../categories.ts";
import { CATEGORY_ICONS } from "../category-icons.ts";
import { itemKey } from "../item-entry.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import { BuyAgainCatalogRow } from "./BuyAgainCatalogRow.tsx";

/**
 * A card in the sheet. Its border is drawn inside it, over the rows (`after:`), so it lines up to the
 * pixel with the border of a pinned header, which has to sit inside the card's clipping.
 */
const SHEET_CARD =
  "relative overflow-clip rounded-[20px] bg-card after:pointer-events-none after:absolute after:inset-0 after:z-[5] after:rounded-[inherit] after:border after:border-border";

/** The card-coloured part of a pinned header: the card's rounded top, with the card's border */
const STICKY_CARD_HEAD_INNER =
  "flex min-h-12 items-center justify-between rounded-t-[20px] border border-b-0 border-border bg-card px-4 py-2";

/**
 * A card's header that pins to the top of the sheet's scroll area, so you always know which aisle
 * you're in. It keeps the card's rounded top while pinned: this outer layer is the sheet's colour, so
 * the corners outside the rounding show the sheet and never the rows sliding underneath. At rest
 * that layer's corners fall outside the card's rounded clipping and don't show.
 *
 * Its `before:` cap reaches a little above it: when the sheet sits at a fractional pixel, the pinned
 * header and the scroll area's edge round differently and a sliver of the row above would peek
 * out. A hairline under it shows only while it's pinned (`sticky-card-head` in globals.css).
 */
function StickyCardHead({ children }: { children: ReactNode }) {
  return (
    <div className="sticky-card-head sticky top-0 z-10 bg-canvas before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-3 before:bg-canvas">
      {children}
      <span
        aria-hidden
        className="sticky-card-rule pointer-events-none absolute inset-x-0 -bottom-px h-px bg-border"
      />
    </div>
  );
}

/**
 * Scrollable catalog body of the Buy again sheet: loading skeleton, empty states, the collapsible
 * "Running low" card with bulk add/undo, and supermarket aisle cards with pinned headers.
 */
export function BuyAgainCatalog({
  loadingList,
  catalog,
  allOnList,
  listName,
  trimmedQuery,
  includeOtherLists,
  runningLowCollapsed,
  runningLowToAddCount,
  bulkUndo,
  bulkUndoActive,
  addTypedCard,
  addTypedAtTop,
  now,
  viewerId,
  openByKey,
  statusOf,
  hintedKey,
  freshKey,
  enterKey,
  editing,
  pendingHideKeys,
  collapsingHideKeys,
  typedQuantity,
  onShowAllLists,
  onExpandRunningLow,
  onAddAllRunningLow,
  onToggleRow,
  onStepQuantity,
  onHideRow,
  onUndoHideRow,
}: {
  loadingList: boolean;
  catalog: CatalogData;
  allOnList: boolean;
  listName: string;
  trimmedQuery: string;
  includeOtherLists: boolean;
  runningLowCollapsed: boolean;
  runningLowToAddCount: number;
  bulkUndo: BulkUndo | null;
  bulkUndoActive: boolean;
  addTypedCard: ReactNode;
  addTypedAtTop: boolean;
  now: Temporal.Instant;
  viewerId: string;
  openByKey: ReadonlyMap<string, ShoppingItem>;
  /** Whether this visit added or unticked it (see list-entry.ts) */
  statusOf: (name: string) => "added" | "unticked" | null;
  hintedKey: string | null;
  freshKey: string | null;
  enterKey: string | null;
  editing: boolean;
  pendingHideKeys: Record<string, unknown>;
  collapsingHideKeys: Record<string, true>;
  typedQuantity: string | null;
  onShowAllLists: () => void;
  onExpandRunningLow: () => void;
  onAddAllRunningLow: () => void;
  onToggleRow: (entry: BuyAgainCatalogItem) => void;
  onStepQuantity: (item: ShoppingItem, delta: 1 | -1) => void;
  onHideRow: (entry: BuyAgainCatalogItem) => void;
  onUndoHideRow: (key: string) => void;
}) {
  if (loadingList) return <CatalogSkeleton />;
  if (allOnList) {
    return (
      <p className="px-6 py-10 text-center text-sm text-pretty text-muted-foreground">
        Everything you've bought before is on {listName} already.
      </p>
    );
  }
  if (catalog.total === 0) {
    return (
      <CatalogEmpty
        trimmedQuery={trimmedQuery}
        listName={listName}
        addTypedCard={addTypedCard}
        offerAllLists={catalog.hasOtherLists && !includeOtherLists}
        onShowAllLists={onShowAllLists}
      />
    );
  }

  function renderRow(entry: BuyAgainCatalogItem) {
    const key = itemKey(entry.name);
    const listItem = openByKey.get(key);
    return (
      <BuyAgainCatalogRow
        key={entry.name}
        entry={entry}
        now={now}
        viewerId={viewerId}
        listItem={listItem}
        addedHere={listItem !== undefined && statusOf(entry.name) === "added"}
        untickedHere={listItem !== undefined && statusOf(entry.name) === "unticked"}
        hinted={hintedKey === key}
        fresh={freshKey === key}
        enterTarget={enterKey === key}
        editing={editing}
        pendingHide={key in pendingHideKeys}
        collapsing={key in collapsingHideKeys}
        typedQuantity={typedQuantity}
        onToggle={() => onToggleRow(entry)}
        onStep={onStepQuantity}
        onHide={() => onHideRow(entry)}
        onUndoHide={() => onUndoHideRow(key)}
      />
    );
  }

  return (
    <div className="space-y-3 pt-1">
      {addTypedAtTop && addTypedCard}
      {catalog.runningLow.length > 0 &&
        (runningLowCollapsed ? (
          <RunningLowFolded
            count={catalog.runningLow.length}
            listName={listName}
            onExpand={onExpandRunningLow}
          />
        ) : (
          <RunningLowCard
            action={
              !editing && (
                <AddAllRunningLow
                  toAdd={runningLowToAddCount}
                  bulkUndo={bulkUndo}
                  bulkUndoActive={bulkUndoActive}
                  listName={listName}
                  onAddAll={onAddAllRunningLow}
                />
              )
            }
          >
            {catalog.runningLow.map(renderRow)}
          </RunningLowCard>
        ))}

      {catalog.sections.map(({ category, items }) => (
        <AisleCard key={category ?? "all"} category={category} count={items.length}>
          {items.map(renderRow)}
        </AisleCard>
      ))}
      {!addTypedAtTop && addTypedCard}
    </div>
  );
}

function CatalogSkeleton() {
  return (
    <div className="space-y-3 pt-1" aria-label="Loading list">
      <div className="overflow-clip rounded-[20px] bg-card shadow-card">
        {[0, 1, 2, 3].map((row) => (
          <div
            key={row}
            className="flex min-h-14 items-center gap-3 border-t border-border px-4 py-3 first:border-t-0"
          >
            <span className="size-7 shrink-0 animate-[skeleton-breathe_1.6s_ease-in-out_infinite] rounded-full bg-muted" />
            <span className="h-4 w-36 animate-[skeleton-breathe_1.6s_ease-in-out_infinite] rounded-md bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Nothing to show: nothing matches what's typed (with the card to add it anyway), or nothing has
 * been bought from this list yet (with a way to look across all lists).
 */
function CatalogEmpty({
  trimmedQuery,
  listName,
  addTypedCard,
  offerAllLists,
  onShowAllLists,
}: {
  trimmedQuery: string;
  listName: string;
  addTypedCard: ReactNode;
  offerAllLists: boolean;
  onShowAllLists: () => void;
}) {
  if (addTypedCard) {
    return (
      <div className="space-y-3 pt-3">
        <p className="px-1 text-sm text-muted-foreground">
          Nothing bought before matching &ldquo;{trimmedQuery}&rdquo;.
        </p>
        {addTypedCard}
      </div>
    );
  }
  if (trimmedQuery) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        Nothing bought before matching &ldquo;{trimmedQuery}&rdquo;.
      </p>
    );
  }
  return (
    <p className="py-10 text-center text-sm text-muted-foreground">
      Nothing from {listName} yet.
      {offerAllLists && (
        <>
          {" "}
          <button
            type="button"
            onClick={onShowAllLists}
            className="font-semibold text-area-fg underline-offset-4 hover:underline"
          >
            Show all lists
          </button>
        </>
      )}
    </p>
  );
}

/** "Running low" folded away, because everything in it is already on the list */
function RunningLowFolded({
  count,
  listName,
  onExpand,
}: {
  count: number;
  listName: string;
  onExpand: () => void;
}) {
  return (
    <section aria-labelledby="buy-again-running-low-heading" className={SHEET_CARD}>
      <button
        type="button"
        aria-expanded={false}
        onClick={onExpand}
        className="flex min-h-14 w-full items-center gap-2.5 px-4 py-2.5 text-left outline-none transition-colors duration-150 hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/70"
      >
        <span
          aria-hidden
          className="grid size-7 shrink-0 place-items-center rounded-[9px] bg-area-tint text-area-fg"
        >
          <CheckIcon weight="bold" className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <h3
            id="buy-again-running-low-heading"
            className="truncate text-[0.9375rem] font-[780] tracking-[-0.01em] [font-stretch:112%]"
          >
            Running low
          </h3>
          <span className="block truncate text-xs text-muted-foreground">
            {count === 1
              ? `It's already on ${listName}`
              : `All ${count} are already on ${listName}`}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-muted-foreground">
          Show
          <CaretDownIcon aria-hidden weight="bold" className="size-3.5" />
        </span>
      </button>
    </section>
  );
}

/** "Running low" open: its rows, with an action in the pinned header */
function RunningLowCard({ action, children }: { action: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby="buy-again-running-low-heading" className={SHEET_CARD}>
      <StickyCardHead>
        <div className={cn(STICKY_CARD_HEAD_INNER, "gap-2")}>
          <h3
            id="buy-again-running-low-heading"
            className="flex min-w-0 items-center gap-2.5 text-[0.9375rem] font-[780] tracking-[-0.01em] [font-stretch:112%]"
          >
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-[9px] bg-area-tint text-area-fg"
            >
              <ClockIcon weight="bold" className="size-4" />
            </span>
            <span className="truncate">Running low</span>
          </h3>
          {action}
        </div>
      </StickyCardHead>
      <ul>{children}</ul>
    </section>
  );
}

/**
 * "Add all 3" while two or more running-low items aren't on the list yet, then "Undo" for a
 * moment after adding them.
 */
function AddAllRunningLow({
  toAdd,
  bulkUndo,
  bulkUndoActive,
  listName,
  onAddAll,
}: {
  toAdd: number;
  bulkUndo: BulkUndo | null;
  bulkUndoActive: boolean;
  listName: string;
  onAddAll: () => void;
}) {
  if (!bulkUndo && toAdd < 2) return null;
  const undoing = bulkUndo && bulkUndoActive;
  return (
    <Button
      type="button"
      variant="soft"
      size="sm"
      data-add-running-low
      aria-label={undoing ? `Undo adding ${bulkUndo.count} to ${listName}` : undefined}
      onClick={undoing ? bulkUndo.undo : onAddAll}
      className="h-9 gap-1.5 rounded-full px-3.5 font-[700] tabular-nums after:-inset-y-1"
    >
      {bulkUndoActive ? (
        <>
          <ArrowCounterClockwiseIcon aria-hidden weight="bold" className="size-4" />
          Undo
        </>
      ) : (
        `Add all ${Math.max(toAdd, bulkUndo?.count ?? 0)}`
      )}
    </Button>
  );
}

/**
 * One supermarket aisle: its icon, name and count pinned at the top, then its rows. On a plain
 * list, the one card of everything bought before, without an aisle.
 */
function AisleCard({
  category,
  count,
  children,
}: {
  category: Category | null;
  count: number;
  children: ReactNode;
}) {
  // A plain list's card has no icon, like the list's own card
  const CategoryIcon = category && CATEGORY_ICONS[category];
  return (
    <section className={SHEET_CARD}>
      <StickyCardHead>
        <h3 className={cn(STICKY_CARD_HEAD_INNER, "gap-3")}>
          <span className="flex min-w-0 items-center gap-2.5">
            {CategoryIcon && (
              <span
                aria-hidden
                className="grid size-7 shrink-0 place-items-center rounded-[9px] bg-area-tint text-area-fg"
              >
                <CategoryIcon weight="bold" className="size-4" />
              </span>
            )}
            <span className="truncate text-[0.9375rem] font-[780] tracking-[-0.01em] [font-stretch:112%]">
              {category ?? "Bought before"}
            </span>
          </span>
          {/* Like Running low, the one card on a plain list needs no count */}
          {category && (
            <span className="shrink-0 text-[0.8125rem] font-semibold text-muted-foreground tabular-nums">
              {count}
            </span>
          )}
        </h3>
      </StickyCardHead>
      <ul>{children}</ul>
    </section>
  );
}
