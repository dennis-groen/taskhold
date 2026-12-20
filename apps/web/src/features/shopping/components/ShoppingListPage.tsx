import { useState } from "react";
import { getRouteApi, useNavigate } from "@tanstack/react-router";

import { BackLink } from "@/components/BackLink.tsx";
import {
  ArrowsDownUpIcon,
  BasketIcon,
  CaretRightIcon,
  CheckCircleIcon,
  ClockCounterClockwiseIcon,
  ConfettiIcon,
} from "@/components/icons.ts";
import { CompactHeader } from "@/components/layout/AreaHeader.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { Fold } from "@/components/layout/Fold.tsx";
import { Button } from "@/components/ui/button";
import { tapFeedback } from "@/lib/haptics.ts";
import { useCheer } from "@/lib/use-cheer.ts";
import { useSettlingItems } from "@/lib/use-settling-items.ts";

import type { BuyAgainChipRow } from "../buy-again-chips.ts";
import type { Category } from "../categories.ts";
import { useBuyAgainChips } from "../buy-again-chips.hooks.ts";
import { useCategoryFolds } from "../category-folds.hooks.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import {
  useBuyAgainHistoryCount,
  useListAisles,
  usePendingToggleIds,
  useShoppingList,
} from "../shopping.hooks.ts";
import { byCategory, groupItems, namesOf } from "../shopping-items.ts";
import { newSinceTrip, tripOf } from "../shopping-trip.ts";
import { AisleOrderSheet } from "./AisleOrderSheet.tsx";
import { BuyAgainChips } from "./BuyAgainChips.tsx";
import { BuyAgainSheet } from "./BuyAgainSheet.tsx";
import { CategorySection } from "./CategorySection.tsx";
import { EditItemSheet } from "./EditItemSheet.tsx";
import { ListMenu } from "./ListMenu.tsx";
import { ListNotFound } from "./ListNotFound.tsx";
import { PhotoViewer } from "./PhotoViewer.tsx";
import { ShoppingTripBar } from "./ShoppingTripBar.tsx";
import { ShoppingItemRow } from "./ShoppingItemRow.tsx";

const routeApi = getRouteApi("/_household/lists/$listId");

const NONE: ReadonlySet<string> = new Set();

/** How many past buys an empty list's launchpad offers */
const LAUNCHPAD_CHIPS = 10;

/**
 * One list, made for the aisle: a compact bar keeps rows on screen, each supermarket section
 * sits in its own card, and the tick is on the right under the thumb. A ticked item sinks to the
 * bottom of its card, and once every item in a section is ticked and settled the card folds to
 * its header so remaining aisles rise up. Adding happens in the dock's field below.
 */
export function ShoppingListPage({ hasHousemates }: { hasHousemates: boolean }) {
  const { listId } = routeApi.useParams();
  const { user } = routeApi.useRouteContext();
  const navigate = useNavigate();
  const { list, gone, toggle, edit, remove, clearChecked, sortAisles, switchAisles, ...photo } =
    useShoppingList(listId, user);
  // Ticks stay where they are for a moment, so a wrong one can be taken back in place. No list
  // ref: rows don't fold away, they move down their own section and completed cards fold once quiet.
  const { settling, quiet, touched } = useSettlingItems();
  // The slab cheers when this person ticks the list's last item
  const { cheer, ticked: cheerOn } = useCheer(list.items, isOpen);
  // Ticks saved here and not yet synced, so their mark can say so
  const unsynced = usePendingToggleIds();
  // The item open in the edit sheet. Looked up on each render, so the sheet closes by itself if a
  // housemate removes the item while it's open.
  const [editingId, setEditingId] = useState<string | null>(null);
  // Set by "Clear ticked", so the empty list congratulates instead of asking for a first item
  const [finished, setFinished] = useState(false);
  // Buy again's full sheet, Sort aisles, or an item's photo: one at a time
  const [sheet, setSheet] = useState<"restock" | "aisles" | { photoOf: string } | null>(null);
  const sheetOpener = (name: "restock" | "aisles") => (open: boolean) =>
    setSheet(open ? name : null);
  const chipRow = useBuyAgainChips(listId, user, { limit: LAUNCHPAD_CHIPS });
  const historyCount = useBuyAgainHistoryCount();
  const launchpad = useLaunchpad(listId, list.items.length, finished);
  const showLaunchpad = !finished && historyCount > 0 && launchpad.open;

  // The household's moved items, in this list's own aisle order, unless it's a plain list
  const aisles = useListAisles(list);
  const aisleSections = byCategory(list.items, aisles);
  const sections = (aisleSections ?? [{ category: null, items: list.items }]).map(
    ({ category, items }) => {
      const { open, checked } = groupItems(items, settling);
      return {
        category,
        items: [...open, ...checked],
        left: open.filter((i) => !i.checked).length,
      };
    },
  );
  const folds = useCategoryFolds(listId, sections, quiet);

  if (gone) return <ListNotFound />;

  const editing = list.items.find((item) => item.id === editingId) ?? null;
  const viewing = photoShown(list.items, sheet);
  const ticked = list.items.filter((item) => item.checked);
  const left = list.items.length - ticked.length;
  // While you're out shopping: what housemates added since you left is marked New, and each tick
  // buzzes, so you can tick without looking twice
  const { trip, mine: shopping } = tripOf(list, user.id);
  const newIds = shopping && trip ? newSinceTrip(list.items, trip, user.id) : NONE;

  const rowProps = (item: ShoppingItem) => ({
    item,
    unsynced: unsynced.has(item.id),
    isNew: newIds.has(item.id),
    viewerId: user.id,
    onToggle: (isChecked: boolean) => {
      if (shopping && isChecked) tapFeedback();
      if (isChecked) cheerOn(item);
      touched(item.id);
      toggle(item.id, isChecked);
    },
    onEdit: () => setEditingId(item.id),
    onShowPhoto: () => setSheet({ photoOf: item.id }),
  });

  return (
    <>
      <CompactHeader
        cheer={cheer}
        back={<BackLink to="/lists" label="Lists" onSlab />}
        title={list.name}
        right={
          <ListMenu
            list={{ id: list.id, name: list.name, itemCount: list.items.length }}
            onSlab
            leaveList={async () => {
              await navigate({ to: "/lists" });
            }}
            aisles={{
              sorted: aisles.sorted,
              onSwitch: switchAisles,
              onSort: () => setSheet("aisles"),
            }}
          />
        }
        meta={
          <>
            <span>
              <b className="text-count mr-[3px] text-base">{left}</b> to get
            </span>
            <span>
              <b className="text-count mr-[3px] text-base">{ticked.length}</b> ticked
            </span>
          </>
        }
        meter={{ done: ticked.length, total: list.items.length }}
      />

      <ShoppingTripBar
        listId={list.id}
        viewer={user}
        newCount={newIds.size}
        allTicked={list.items.length > 0 && left === 0}
        hasHousemates={hasHousemates}
      />

      <Fold open={showLaunchpad} speed="slow">
        <div className="pt-3 lg:pt-4">
          <EmptyListRestock
            listName={list.name}
            hasItems={list.items.length > 0}
            chipRow={chipRow}
            onBrowseAll={() => setSheet("restock")}
            onDismiss={launchpad.dismiss}
          />
        </div>
      </Fold>

      {list.items.length > 0 ? (
        <div
          // Fades in again when the list switches between aisles and A to Z
          key={`${listId}-${aisles.sorted}`}
          className="mt-3 space-y-3 transition-[opacity,translate] duration-200 ease-(--ease-out) lg:mt-4 lg:space-y-4 starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none"
        >
          {sections.map(({ category, items, left: sectionLeft }) => {
            return (
              <CategorySection
                key={category ?? "all"}
                category={category}
                left={sectionLeft}
                total={items.length}
                folded={folds.isFolded(category)}
                canFold={folds.canFold(category)}
                onToggleFold={() => category && folds.toggle(category)}
              >
                {items.map((item) => (
                  <ShoppingItemRow
                    key={item.id}
                    settling={settling.has(item.id)}
                    {...rowProps(item)}
                  />
                ))}
              </CategorySection>
            );
          })}
        </div>
      ) : finished || historyCount === 0 ? (
        <EmptyState className="mt-6" icon={finished ? ConfettiIcon : BasketIcon}>
          {finished ? "Shopping done. Nice one." : "Nothing to get. Add the first item below."}
        </EmptyState>
      ) : null}

      <SortAislesLink shown={aisleSections !== null} onOpen={() => setSheet("aisles")} />

      {ticked.length > 0 && (
        <ClearTicked
          ticked={ticked}
          allTicked={left === 0}
          shopping={shopping}
          listName={list.name}
          onClear={() => {
            clearChecked();
            setFinished(left === 0);
          }}
        />
      )}

      <AisleOrderSheet
        open={sheet === "aisles"}
        onOpenChange={sheetOpener("aisles")}
        listName={list.name}
        order={aisles.order}
        waiting={waitingByAisle(list.items, aisles.of)}
        onSave={(order) => {
          sortAisles(order);
          // The cards to look at are at the top: there, in their new order
          window.scrollTo({
            top: 0,
            behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          });
        }}
      />

      <EditItemSheet
        item={editing}
        listName={list.name}
        sortsIntoAisles={aisles.sorted}
        viewerId={user.id}
        onSave={(input) => editing && edit(editing, input)}
        onRemove={() => editing && remove(editing.id)}
        onClose={() => setEditingId(null)}
        photo={{ add: photo.addPhoto, remove: photo.removePhoto, putBack: photo.putPhotoBack }}
      />

      <PhotoViewer item={viewing} onClose={() => setSheet(null)} />

      <BuyAgainSheet
        open={sheet === "restock"}
        onOpenChange={sheetOpener("restock")}
        listId={listId}
        listName={list.name}
        viewer={user}
      />
    </>
  );
}

/** The item whose photo is open; null once a housemate removes it, or its photo, while it's open */
function photoShown(items: ShoppingItem[], sheet: string | { photoOf: string } | null) {
  if (typeof sheet !== "object" || sheet === null) return null;
  return items.find((item) => item.id === sheet.photoOf && item.photoId) ?? null;
}

/** Under the aisle cards, where someone who just walked them in the wrong order looks next */
function SortAislesLink({ shown, onOpen }: { shown: boolean; onOpen: () => void }) {
  if (!shown) return null;
  return (
    <div className="mt-3 flex justify-center">
      <Button
        type="button"
        variant="ghost"
        onClick={onOpen}
        className="gap-1.5 rounded-full text-muted-foreground"
      >
        <ArrowsDownUpIcon aria-hidden weight="bold" className="size-4" />
        Sort aisles to match your shop
      </Button>
    </div>
  );
}

/** How many items each aisle has still to get */
function waitingByAisle(
  items: ShoppingItem[],
  aisleOf: (name: string) => Category,
): Map<Category, number> {
  const waiting = new Map<Category, number>();
  for (const item of items) {
    if (item.checked) continue;
    const aisle = aisleOf(item.name);
    waiting.set(aisle, (waiting.get(aisle) ?? 0) + 1);
  }
  return waiting;
}

/**
 * Whether the empty-list launchpad is open. It stays open while you tap several items in a row,
 * instead of vanishing after the first tap. It opens again if the list empties while it's shown
 * (not after "Clear ticked", which congratulates instead), and starts afresh on another list.
 */
function useLaunchpad(listId: string, itemCount: number, finished: boolean) {
  const [state, setState] = useState(() => ({ listId, open: itemCount === 0 }));
  if (state.listId !== listId) {
    setState({ listId, open: itemCount === 0 });
  } else if (itemCount === 0 && !finished && !state.open) {
    setState({ listId, open: true });
  }
  return {
    open: itemCount === 0 || state.open,
    dismiss: () => setState({ listId, open: false }),
  };
}

/**
 * "Everything's in the basket" once all are ticked, and the button that clears the ticked ones.
 * Clearing ends your own trip too (the API does both), so on your trip with everything ticked it's
 * the one step that finishes the shop: "Done shopping".
 */
function ClearTicked({
  ticked,
  allTicked,
  shopping,
  listName,
  onClear,
}: {
  ticked: ShoppingItem[];
  allTicked: boolean;
  /** The viewer is out shopping for this list */
  shopping: boolean;
  listName: string;
  onClear: () => void;
}) {
  const finishes = shopping && allTicked;
  return (
    <>
      {allTicked && (
        <p className="mt-6 flex items-center justify-center gap-1.5 text-sm font-semibold text-muted-foreground">
          <CheckCircleIcon aria-hidden weight="fill" className="size-4 text-area-fg" />
          Everything's in the basket
        </p>
      )}
      <div className="mt-6">
        <Button
          size="xl"
          variant={finishes ? "default" : "secondary"}
          className="w-full"
          onClick={onClear}
        >
          {finishes ? "Done shopping" : `Clear ${ticked.length} ticked`}
        </Button>
        <p className="mt-2 px-2 text-center text-[0.8125rem] text-muted-foreground">
          {shopping && !finishes && "Also ends your trip. "}
          Takes {namesOf(ticked.map((item) => item.name))} off {listName} for everyone
          {finishes ? " and ends your trip" : ""}. Buy again still remembers them.
        </p>
      </div>
    </>
  );
}

/**
 * Empty-list launchpad: lets you kick off a weekly shop right on the canvas with wrapped regulars,
 * a one-tap "Add all" shortcut, or the full aisle-grouped Buy again sheet.
 */
function EmptyListRestock({
  listName,
  hasItems,
  chipRow,
  onBrowseAll,
  onDismiss,
}: {
  listName: string;
  hasItems: boolean;
  chipRow: BuyAgainChipRow;
  onBrowseAll: () => void;
  onDismiss: () => void;
}) {
  const { chips } = chipRow;
  return (
    <section
      aria-labelledby="empty-restock-heading"
      className="rounded-[20px] bg-card p-4 shadow-card"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-area-tint text-area-fg"
          >
            <ClockCounterClockwiseIcon weight="bold" className="size-4" />
          </span>
          <div className="min-w-0">
            <h2
              id="empty-restock-heading"
              className="truncate text-[0.9375rem] font-[780] tracking-[-0.01em] [font-stretch:112%]"
            >
              {chips.length > 0 ? "Buy again" : "Ready to restock?"}
            </h2>
            <p className="truncate text-xs text-muted-foreground">
              {chips.length > 0
                ? `Tap to add to ${listName}, or type below.`
                : "Browse what you've bought before, or type below."}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBrowseAll}
            className="h-9 gap-1 rounded-full px-3 text-area-fg after:-inset-y-1"
          >
            <span>Browse all</span>
            <CaretRightIcon aria-hidden weight="bold" className="size-3.5" />
          </Button>
          {hasItems && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onDismiss}
              className="h-9 rounded-full px-3.5 font-[700] after:-inset-y-1"
            >
              Done
            </Button>
          )}
        </div>
      </div>

      {chips.length > 0 && (
        <>
          <BuyAgainChips
            chips={chips}
            label="Past buys to add"
            onTap={(name) => {
              chipRow.tap(name);
            }}
            toggles={chipRow.toggles}
            wrap
            className="mt-3.5"
          />

          {chipRow.addable >= 2 && (
            <Button
              type="button"
              variant="soft"
              size="lg"
              onClick={() => {
                chipRow.addAll();
              }}
              className="mt-4 w-full rounded-2xl"
            >
              Add these {chipRow.addable}
            </Button>
          )}
        </>
      )}
    </section>
  );
}

/** Still to buy */
function isOpen(item: ShoppingItem) {
  return !item.checked;
}
