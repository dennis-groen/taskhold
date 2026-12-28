import { useRef, useState, type ReactNode, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";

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
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { tapFeedback } from "@/lib/haptics.ts";
import { useCheer } from "@/lib/use-cheer.ts";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { usePassedUnderHeader } from "@/lib/use-passed-under-header.ts";

import { cn } from "cn";

import type { BuyAgainChipRow } from "../buy-again-chips.ts";
import { useBuyAgainChips } from "../buy-again-chips.hooks.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import {
  useBuyAgainBeside,
  useBuyAgainHistoryCount,
  useListAisles,
  usePendingToggleIds,
  useShoppingList,
} from "../shopping.hooks.ts";
import {
  launchpadFor,
  listCanvas,
  waitingByAisle,
  type Launchpad,
  type ListSection,
} from "../list-board.ts";
import { cartPreview } from "../list-cart.ts";
import { nextToShop } from "../list-preview.ts";
import { useShoppingCard } from "../shopping-card.hooks.ts";
import { listsQuery } from "../shopping.queries.ts";
import { useCompany, useFinish } from "../shopping-trip.hooks.ts";
import { clearHint, showsAddedBy } from "../shopping-trip.ts";
import { namesOf } from "../shopping-items.ts";
import { AisleGroup } from "./AisleGroup.tsx";
import { AisleOrderSheet } from "./AisleOrderSheet.tsx";
import { BuyAgainChips } from "./BuyAgainChips.tsx";
import { BuyAgainPanel } from "./BuyAgainPanel.tsx";
import { BuyAgainSheet } from "./BuyAgainSheet.tsx";
import { DockCardRoom } from "./DockCard.tsx";
import { EditItemSheet } from "./EditItemSheet.tsx";
import { InCart } from "./InCart.tsx";
import { hasCompany } from "../trip-company.ts";
import { ListMeta } from "./ListMeta.tsx";
import { ListMenu } from "./ListMenu.tsx";
import { ListNotFound } from "./ListNotFound.tsx";
import { PhotoViewer } from "./PhotoViewer.tsx";
import { ShoppingTripBar } from "./ShoppingTripBar.tsx";
import { ShoppingItemRow } from "./ShoppingItemRow.tsx";

const routeApi = getRouteApi("/_household/lists/$listId");

/** How many past buys an empty list's launchpad offers */
const LAUNCHPAD_CHIPS = 10;

/**
 * One list, made for the aisle: a compact bar keeps rows on screen, what's to get sits on one card
 * under slim aisle labels that stay in view, and the tick is on the right under the thumb. A ticked
 * item folds away into In cart below, where the list is cleared. Adding happens in the dock's
 * field below.
 */
export function ShoppingListPage({ hasHousemates }: { hasHousemates: boolean }) {
  const { listId } = routeApi.useParams();
  // Afresh for each list, so what's held and said on one never carries over to the next
  return <OpenList key={listId} listId={listId} hasHousemates={hasHousemates} />;
}

function OpenList({ listId, hasHousemates }: { listId: string; hasHousemates: boolean }) {
  const { user } = routeApi.useRouteContext();
  const navigate = useNavigate();
  const { list, gone, toggle, edit, remove, clearChecked, sortAisles, switchAisles, ...photo } =
    useShoppingList(listId, user);
  const pageRef = useRef<HTMLDivElement>(null);
  useKeptFocus(
    pageRef,
    (root) =>
      root.querySelector<HTMLElement>("[data-in-cart-trigger]") ??
      root.querySelector<HTMLElement>("[role='checkbox']"),
    list.items.length > 0,
  );
  // The slab cheers when this person ticks the list's last item
  const { cheer, ticked: cheerOn } = useCheer(list.items, isOpen);
  // Ticks saved here and not yet synced, so their mark can say so
  const unsynced = usePendingToggleIds();
  // The item open in the edit sheet. Looked up on each render, so the sheet closes by itself if a
  // housemate removes the item while it's open.
  const [editingId, setEditingId] = useState<string | null>(null);
  // Buy again's full sheet, Sort aisles, or an item's photo: one at a time
  const [sheet, setSheet] = useState<"restock" | "aisles" | { photoOf: string } | null>(null);
  const sheetOpener = (name: "restock" | "aisles") => (open: boolean) =>
    setSheet(open ? name : null);
  const chipRow = useBuyAgainChips(listId, user, {
    limit: LAUNCHPAD_CHIPS,
    fromOtherLists: true,
  });
  const historyCount = useBuyAgainHistoryCount();
  const beside = useBuyAgainBeside();

  // The household's moved items, in this list's own aisle order, unless it's a plain list
  const aisles = useListAisles(list);
  const { board, settling, tapped, listRef, announcement } = useShoppingCard(list, aisles, user.id);
  const { finished, finishedBy, finish } = useFinish({
    trip: board.trip,
    itemCount: list.items.length,
  });
  const launchpad = useLaunchpad(listId, list.items.length, finished !== null);
  const company = useCompany(board.trip, list.items);
  // Once the trip bar has scrolled under the header, the header says where the others were last seen
  const barRef = useRef<HTMLDivElement>(null);
  const barScrolledAway = usePassedUnderHeader(barRef, board.shopping);
  const canvas = listCanvas(
    { itemCount: list.items.length },
    {
      finished: finished !== null,
      // The panel beside the list offers what the launchpad would
      historyCount: beside ? 0 : historyCount,
      launchpadOpen: launchpad.open,
      borrowedUnused: chipRow.fromOtherLists && !chipRow.chips.some((chip) => chip.added),
    },
  );

  if (gone) return <ListNotFound />;

  const editing = list.items.find((item) => item.id === editingId) ?? null;
  const viewing = photoShown(list.items, sheet);
  const { ticked, left, shopping, newIds } = board;

  const row = (item: ShoppingItem) => (
    <ShoppingItemRow
      key={item.id}
      item={item}
      settling={settling.has(item.id)}
      unsynced={unsynced.has(item.id)}
      isNew={newIds.has(item.id)}
      viewerId={user.id}
      showAddedBy={showsAddedBy({ onMyTrip: shopping, isNew: newIds.has(item.id) })}
      onToggle={(isChecked) => {
        // While you're out shopping each tick buzzes, so you can tick without looking twice
        if (shopping && isChecked) tapFeedback();
        if (isChecked) cheerOn(item);
        tapped(item, isChecked);
        toggle(item.id, isChecked);
      }}
      onEdit={() => setEditingId(item.id)}
      onShowPhoto={() => setSheet({ photoOf: item.id })}
    />
  );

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
          <ListMeta
            board={board}
            items={list.items}
            aisles={aisles}
            left={company.left}
            barScrolledAway={barScrolledAway}
          />
        }
        meter={{
          done: ticked.length,
          total: list.items.length,
          yields: barScrolledAway && hasCompany(company),
        }}
      />

      {/* Always there, so screen readers hear each change (see useShoppingCard) */}
      <output className="sr-only">{announcement}</output>
      <output className="sr-only">
        {finished === "together" ? finishedWords(finished, finishedBy) : company.said}
      </output>

      <TwoColumns
        side={beside && <BuyAgainPanel listId={listId} listName={list.name} viewer={user} />}
        main={
          <>
            <ShoppingTripBar
              listId={list.id}
              viewer={user}
              newCount={newIds.size}
              allTicked={board.allTicked}
              hasHousemates={hasHousemates}
              items={list.items}
              aisles={aisles}
              left={company.left}
              barRef={barRef}
            />

            {/* Room at the sides and below for the card's lift, which the Fold would clip */}
            <Fold
              open={canvas.launchpad}
              speed="slow"
              className={cn("-mx-2", canvas.launchpad && "-mb-3")}
            >
              <div className="px-2 pt-3 pb-3 lg:pt-4">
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
              <AislesAndCart
                // Fades in again when the list switches between aisles and A to Z
                key={String(aisles.sorted)}
                pageRef={pageRef}
                listRef={listRef}
                sections={board.sections}
                row={row}
              >
                {board.cart.length > 0 && (
                  <InCart
                    count={ticked.length}
                    last={cartPreview(board.cart, user.id, shopping)}
                    allTicked={board.allTicked}
                    action={
                      <ClearTicked
                        ticked={ticked}
                        allTicked={board.allTicked}
                        shopping={shopping}
                        hint={clearHint({
                          shopping,
                          allTicked: board.allTicked,
                          others: board.trip.others,
                        })}
                        finishesTrip={board.clearFinishesTrip}
                        listName={list.name}
                        onClear={() => {
                          clearChecked();
                          finish(left === 0);
                        }}
                      />
                    }
                  >
                    {board.cart.map(row)}
                  </InCart>
                )}
              </AislesAndCart>
            ) : canvas.empty ? (
              <EmptyState
                className="mt-6"
                icon={canvas.empty === "finished" ? ConfettiIcon : BasketIcon}
              >
                {canvas.empty === "finished" ? (
                  <>
                    <span className="block">{finishedWords(finished, finishedBy)}</span>
                    <NextList doneId={listId} />
                  </>
                ) : (
                  "Nothing to get. Add the first item below."
                )}
              </EmptyState>
            ) : null}

            <SortAislesLink shown={board.inAisles} onOpen={() => setSheet("aisles")} />
            <DockCardRoom />
          </>
        }
      />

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
        open={sheet === "restock" && !beside}
        onOpenChange={sheetOpener("restock")}
        listId={listId}
        listName={list.name}
        viewer={user}
      />
    </>
  );
}

/** What's to get on one card, aisle by aisle, and In cart (the children) below it */
function AislesAndCart({
  pageRef,
  listRef,
  sections,
  row,
  children,
}: {
  pageRef: RefObject<HTMLDivElement | null>;
  listRef: RefObject<HTMLDivElement | null>;
  sections: ListSection[];
  row: (item: ShoppingItem) => ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      ref={pageRef}
      className="mt-3 space-y-3 transition-[opacity,translate] duration-200 ease-(--ease-out) lg:mt-4 lg:space-y-4 starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none"
    >
      {sections.length > 0 && (
        <div
          ref={listRef}
          data-focus-zone
          // Clipped without becoming a scroller, which would stop the labels sticking
          className="overflow-clip rounded-[20px] bg-card shadow-card [&>div:first-child>h2]:border-t-0"
        >
          {sections.map(({ category, items, left }) => (
            <AisleGroup key={category ?? "all"} category={category} left={left}>
              {items.map(row)}
            </AisleGroup>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

/** After Done shopping, the way on to the next list with something to get */
function NextList({ doneId }: { doneId: string }) {
  const { data: lists = [] } = useQuery(listsQuery());
  const next = nextToShop(lists, doneId);
  if (!next) return null;
  return (
    <Link
      to="/lists/$listId"
      params={{ listId: next.id }}
      className={cn(buttonVariants({ variant: "soft", size: "lg" }), "mt-4 max-w-full")}
    >
      <span className="truncate">{next.name}</span>
      <span className="shrink-0">· {next.openCount} to get</span>
      <CaretRightIcon aria-hidden weight="bold" className="size-4" />
    </Link>
  );
}

/** The item whose photo is open; null once a housemate removes it, or its photo, while it's open */
function photoShown(items: ShoppingItem[], sheet: string | { photoOf: string } | null) {
  if (typeof sheet !== "object" || sheet === null) return null;
  return items.find((item) => item.id === sheet.photoOf && item.photoId) ?? null;
}

/** Under the list, where someone who just walked them in the wrong order looks next */
function SortAislesLink({ shown, onOpen }: { shown: boolean; onOpen: () => void }) {
  if (!shown) return null;
  return (
    <div className="mt-3 flex justify-center">
      <Button
        type="button"
        variant="ghost"
        onClick={onOpen}
        className="min-h-11 gap-1.5 rounded-full text-muted-foreground"
      >
        <ArrowsDownUpIcon aria-hidden weight="bold" className="size-4" />
        Sort aisles to match your shop
      </Button>
    </div>
  );
}

/** The empty list after a shop, crediting the person you were out with when they finished it */
function finishedWords(finished: "here" | "together" | null, by: string | null): string {
  if (finished !== "together") return "Shopping done. Nice one.";
  return by ? `${by} finished the shopping. Nice one.` : "Your trip is done. Nice one.";
}

/** Holds the empty-list launchpad's open state across renders; list-board.ts decides it */
function useLaunchpad(listId: string, itemCount: number, finished: boolean) {
  const now = { listId, itemCount, finished };
  const [state, setState] = useState<Launchpad>(() => launchpadFor(null, now));
  const next = launchpadFor(state, now);
  if (next !== state) setState(next);
  return {
    open: itemCount === 0 || state.open,
    dismiss: () => setState({ listId, open: false }),
  };
}

/**
 * Inside In cart: the button that clears the ticked ones. Clearing takes you off the trip too (the API
 * does both), so on your trip with everything ticked it's the one step that finishes the shop:
 * "Done shopping". The names are for screen readers; the rows above show them.
 */
function ClearTicked({
  ticked,
  allTicked,
  shopping,
  hint,
  finishesTrip: finishes,
  listName,
  onClear,
}: {
  ticked: ShoppingItem[];
  allTicked: boolean;
  /** The viewer is out shopping for this list */
  shopping: boolean;
  /** What clearing does, said under the button (clearHint) */
  hint: string;
  /** Clearing now ends the viewer's trip with everything ticked: "Done shopping" */
  finishesTrip: boolean;
  listName: string;
  onClear: () => void;
}) {
  return (
    <>
      {/* On your trip the bar above says it already */}
      {allTicked && !shopping && (
        <p className="mb-3 flex items-center justify-center gap-1.5 text-sm font-semibold text-muted-foreground">
          <CheckCircleIcon aria-hidden weight="fill" className="size-4 text-area-fg" />
          Everything's in the cart
        </p>
      )}
      <Button
        size="xl"
        variant={finishes ? "default" : "secondary"}
        className="w-full"
        onClick={onClear}
      >
        {finishes ? "Done shopping" : `Clear ${ticked.length} ticked`}
      </Button>
      <p className="mt-2 px-2 text-center text-[0.8125rem] text-balance text-muted-foreground">
        {hint}
        <span className="sr-only">
          . This takes {namesOf(ticked.map((item) => item.name))} off {listName}. Buy again still
          remembers them
        </span>
      </p>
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
            <p className="text-xs text-balance text-muted-foreground">
              {chips.length === 0
                ? "Browse past buys, or type below."
                : chipRow.fromOtherLists
                  ? "What you often get for your other lists."
                  : `Tap to add to ${listName}, or type below.`}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onBrowseAll}
            className="h-9 gap-1 rounded-full px-3 text-area-fg after:-inset-y-1.5"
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
              className="h-9 rounded-full px-3.5 font-[700] after:-inset-y-1.5"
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
