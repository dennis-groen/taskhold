import { useState } from "react";
import { getRouteApi, useNavigate } from "@tanstack/react-router";

import { BackLink } from "@/components/BackLink.tsx";
import {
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
import { useSettlingItems } from "@/lib/use-settling-items.ts";

import type { BuyAgainChipRow } from "../buy-again-chips.ts";
import { useBuyAgainChips } from "../buy-again-chips.hooks.ts";
import type { Category } from "../categories.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import {
  useBuyAgainHistoryCount,
  usePendingToggleIds,
  useShoppingList,
} from "../shopping.hooks.ts";
import {
  byCategory,
  groupItems,
  namesOf,
  reconcileFolds,
  sameCategories,
  type FoldState,
} from "../shopping-items.ts";
import { BuyAgainChips } from "./BuyAgainChips.tsx";
import { BuyAgainSheet } from "./BuyAgainSheet.tsx";
import { CategorySection } from "./CategorySection.tsx";
import { EditItemSheet } from "./EditItemSheet.tsx";
import { ListMenu } from "./ListMenu.tsx";
import { ListNotFound } from "./ListNotFound.tsx";
import { ShoppingTripBar } from "./ShoppingTripBar.tsx";
import { ShoppingItemRow } from "./ShoppingItemRow.tsx";
import { m } from "@/paraglide/messages.js";
import { messageParts } from "@/lib/message-parts.tsx";

const routeApi = getRouteApi("/_household/lists/$listId");

/** How many past buys an empty list's launchpad offers */
const LAUNCHPAD_CHIPS = 10;

/**
 * One list, made for the aisle: a compact bar keeps rows on screen, each supermarket section
 * sits in its own card, and the tick is on the right under the thumb. A ticked item sinks to the
 * bottom of its card, and once every item in a section is ticked and settled the card folds to
 * its header so remaining aisles rise up. Adding happens in the dock's field below.
 */
export function ShoppingListPage() {
  const { listId } = routeApi.useParams();
  const { user } = routeApi.useRouteContext();
  const navigate = useNavigate();
  const { list, gone, toggle, edit, remove, clearChecked } = useShoppingList(listId, user);
  // Ticks stay where they are for a moment, so a wrong one can be taken back in place. No list
  // ref: rows don't fold away, they move down their own section and completed cards fold once quiet.
  const { settling, touched } = useSettlingItems();
  // Ticks saved here and not yet synced, so their mark can say so
  const unsynced = usePendingToggleIds();
  // The item open in the edit sheet. Looked up on each render, so the sheet closes by itself if a
  // housemate removes the item while it's open.
  const [editingId, setEditingId] = useState<string | null>(null);
  // Set by "Clear ticked", so the empty list congratulates instead of asking for a first item
  const [finished, setFinished] = useState(false);
  const [restockOpen, setRestockOpen] = useState(false);
  const chipRow = useBuyAgainChips(listId, user, { limit: LAUNCHPAD_CHIPS });
  const historyCount = useBuyAgainHistoryCount();
  const launchpad = useLaunchpad(listId, list.items.length, finished);
  const showLaunchpad = !finished && historyCount > 0 && launchpad.open;

  const sections = (byCategory(list.items) ?? [{ category: null, items: list.items }]).map(
    ({ category, items }) => {
      const { open, checked } = groupItems(items, settling);
      return {
        category,
        items: [...open, ...checked],
        left: open.filter((i) => !i.checked).length,
      };
    },
  );
  const folds = useCategoryFolds(listId, sections, settling.size === 0);

  if (gone) return <ListNotFound />;

  const editing = list.items.find((item) => item.id === editingId) ?? null;
  const ticked = list.items.filter((item) => item.checked);
  const left = list.items.length - ticked.length;

  const rowProps = (item: ShoppingItem) => ({
    item,
    unsynced: unsynced.has(item.id),
    viewerId: user.id,
    onToggle: (isChecked: boolean) => {
      touched(item.id);
      toggle(item.id, isChecked);
    },
    onEdit: () => setEditingId(item.id),
  });

  return (
    <>
      <CompactHeader
        back={<BackLink to="/lists" label={m.shopping_lists_back()} onSlab />}
        title={list.name}
        right={
          <ListMenu
            list={{ id: list.id, name: list.name, itemCount: list.items.length }}
            onSlab
            leaveList={async () => {
              await navigate({ to: "/lists" });
            }}
          />
        }
        meta={
          <>
            <span>
              {messageParts(
                m.shopping_meta_to_get,
                { number: <b className="text-count mr-[3px] text-base">{left}</b> },
                { count: left },
              )}
            </span>
            <span>
              {messageParts(
                m.shopping_meta_ticked,
                { number: <b className="text-count mr-[3px] text-base">{ticked.length}</b> },
                { count: ticked.length },
              )}
            </span>
          </>
        }
        meter={{ done: ticked.length, total: list.items.length }}
      />

      <ShoppingTripBar listId={list.id} viewer={user} items={list.items} />

      <Fold open={showLaunchpad} speed="slow">
        <div className="pt-3 lg:pt-4">
          <EmptyListRestock
            listName={list.name}
            hasItems={list.items.length > 0}
            chipRow={chipRow}
            onBrowseAll={() => setRestockOpen(true)}
            onDismiss={launchpad.dismiss}
          />
        </div>
      </Fold>

      {list.items.length > 0 ? (
        <div
          key={listId}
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
          {finished ? m.shopping_done_nice() : m.shopping_nothing_to_get()}
        </EmptyState>
      ) : null}

      {ticked.length > 0 && (
        <ClearTicked
          ticked={ticked}
          allTicked={left === 0}
          listName={list.name}
          onClear={() => {
            clearChecked();
            setFinished(left === 0);
          }}
        />
      )}

      <EditItemSheet
        item={editing}
        listName={list.name}
        viewerId={user.id}
        onSave={(input) => editing && edit(editing, input)}
        onRemove={() => editing && remove(editing.id)}
        onClose={() => setEditingId(null)}
      />

      <BuyAgainSheet
        open={restockOpen}
        onOpenChange={setRestockOpen}
        listId={listId}
        listName={list.name}
        viewer={user}
      />
    </>
  );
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
 * Which aisle cards are folded. A card whose items are all ticked folds once the list is quiet (no
 * tick still settling); tapping its header opens it for a peek, and again folds it.
 */
function useCategoryFolds(
  listId: string,
  sections: { category: Category | null; items: ShoppingItem[] }[],
  quiet: boolean,
) {
  const allDone = new Set<Category>(
    sections.flatMap(({ category, items }) =>
      category !== null && items.length > 0 && items.every((item) => item.checked)
        ? [category]
        : [],
    ),
  );
  // Seeded from `allDone` so a list opened with finished aisles starts folded with no flash.
  const [tracking, setTracking] = useState<{ listId: string; state: FoldState }>(() => ({
    listId,
    state: { folded: allDone, peeked: new Set() },
  }));
  const current: FoldState =
    tracking.listId === listId ? tracking.state : { folded: allDone, peeked: new Set<Category>() };
  const next = reconcileFolds(current, allDone, quiet);
  if (
    tracking.listId !== listId ||
    !sameCategories(current.folded, next.folded) ||
    !sameCategories(current.peeked, next.peeked)
  ) {
    setTracking({ listId, state: next });
  }

  function toggle(category: Category) {
    setTracking((prev) => {
      const base = prev.listId === listId ? prev.state : next;
      const folded = new Set(base.folded);
      const peeked = new Set(base.peeked);
      if (folded.has(category)) {
        folded.delete(category);
        peeked.add(category);
      } else {
        peeked.delete(category);
        if (allDone.has(category)) folded.add(category);
      }
      return { listId, state: { folded, peeked } };
    });
  }

  const isFolded = (category: Category | null) => category !== null && next.folded.has(category);
  return {
    isFolded,
    canFold: (category: Category | null) =>
      category !== null &&
      (isFolded(category) || (allDone.has(category) && next.peeked.has(category))),
    toggle,
  };
}

/** "Everything's in the basket" once all are ticked, and the button that clears the ticked ones */
function ClearTicked({
  ticked,
  allTicked,
  listName,
  onClear,
}: {
  ticked: ShoppingItem[];
  allTicked: boolean;
  listName: string;
  onClear: () => void;
}) {
  return (
    <>
      {allTicked && (
        <p className="mt-6 flex items-center justify-center gap-1.5 text-sm font-semibold text-muted-foreground">
          <CheckCircleIcon aria-hidden weight="fill" className="size-4 text-area-fg" />
          {m.shopping_all_in_basket()}
        </p>
      )}
      <div className="mt-6">
        <Button size="xl" variant="secondary" className="w-full" onClick={onClear}>
          {m.shopping_clear_ticked({ count: ticked.length })}
        </Button>
        <p className="mt-2 px-2 text-center text-[0.8125rem] text-muted-foreground">
          {m.shopping_clear_ticked_detail({
            names: namesOf(ticked.map((item) => item.name)),
            list: listName,
          })}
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
              {chips.length > 0 ? m.buy_again_title() : m.shopping_ready_to_restock()}
            </h2>
            <p className="truncate text-xs text-muted-foreground">
              {chips.length > 0
                ? m.shopping_restock_tap({ list: listName })
                : m.shopping_restock_browse()}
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
            <span>{m.shopping_browse_all()}</span>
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
              {m.common_done()}
            </Button>
          )}
        </div>
      </div>

      {chips.length > 0 && (
        <>
          <BuyAgainChips
            chips={chips}
            label={m.shopping_past_buys_to_add()}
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
              {m.shopping_add_these({ count: chipRow.addable })}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
