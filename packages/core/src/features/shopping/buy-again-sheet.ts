import type { QueryClient } from "@tanstack/react-query";

import { runChange } from "../../lib/offline-changes.ts";
import type { PersonSummary } from "../../lib/shared-with.ts";

import { pastBuyHides, type HiddenRows, type HideEvent } from "./buy-again-hides.ts";
import {
  buyAgainFor,
  runningLowToAdd,
  type BuyAgainCatalog,
  type BuyAgainCatalogItem,
  type FilterEnterTarget,
} from "./buy-again.ts";
import { enterChoices } from "./buy-again-enter.ts";
import { announcementFor } from "./buy-again-said.ts";
import { openingOrder, withoutWaiting, type OpeningOrder } from "./buy-again-opening.ts";
import { itemKey, parseEntry, waitingOn, type Entry } from "./item-entry.ts";
import { stepQuantity } from "./item-quantity.ts";
import { listEntry, offerUndoAll, type Outcome } from "./list-entry.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { cachedAisles } from "./aisles.ts";
import type { Category } from "./categories.ts";
import { historyQuery, listQuery } from "./shopping.queries.ts";

const UNDO_MS = 6_000;
export const UNDONE_FALLBACK_MS = 1_000;

export type BulkUndo = {
  count: number;
  undo: () => void;
  undone?: boolean;
};

export type UndoBar = {
  message: string;
  undo: () => void;
};

export type SheetEffect =
  | { kind: "announce"; message: string }
  | { kind: "focus-row"; key: string; control: "undo" | "hide" }
  | { kind: "rescue-focus"; from: { row: string } | "undo-bar" }
  | { kind: "rescue-lost-focus" }
  | { kind: "flash"; key: string }
  | { kind: "reveal"; key: string }
  | { kind: "typing-hint"; message: string }
  | { kind: "blur-search" };

export type AddTyped = {
  name: string;
  quantity: string | null;
  existing: ShoppingItem | undefined;
  enterTarget: boolean;
  aisle: Category | null;
};

export type SheetView = {
  listName: string;
  loadingList: boolean;
  hasHistory: boolean;
  query: string;
  trimmedQuery: string;
  resultsFor: string;
  typedQuantity: string | null;
  includeOtherLists: boolean;
  editing: boolean;
  catalog: BuyAgainCatalog;
  allOnList: boolean;
  openByKey: ReadonlyMap<string, ShoppingItem>;
  openCount: number;
  toAdd: readonly BuyAgainCatalogItem[];
  runningLowCollapsed: boolean;
  enter: FilterEnterTarget | null;
  enterKey: string | null;
  addTyped: AddTyped | null;
  status: (name: string) => "added" | "unticked" | null;
  hidden: HiddenRows["hidden"];
  folding: HiddenRows["folding"];
  bulkUndo: BulkUndo | null;
  bulkUndoActive: boolean;
  undoBar: UndoBar | null;
  lastUndoBar: UndoBar | null;
};

export type BuyAgainSheetOpening = {
  readonly listId: string;
  readonly now: Temporal.Instant;
  subscribe: (onChange: () => void) => () => void;
  snapshot: () => { readonly query: string };
  effects: (listener: (effect: SheetEffect) => void) => () => void;
  view: (resultsFor?: string) => SheetView;
  type: (text: string) => void;
  showOtherLists: (on: boolean) => void;
  expandRunningLow: () => void;
  tap: (pastBuy: BuyAgainCatalogItem) => void;
  enter: (resultsFor?: string) => void;
  addTyped: () => void;
  addAll: (resultsFor?: string) => void;
  step: (item: ShoppingItem, delta: 1 | -1) => void;
  setEditing: (on: boolean) => void;
  hide: (pastBuy: BuyAgainCatalogItem) => void;
  undoHide: (key: string) => void;
  commitHides: () => void;
  leave: () => void;
  close: () => void;
};

type State = HiddenRows & {
  query: string;
  includeOtherLists: boolean;
  editing: boolean;
  runningLowExpanded: boolean;
  bulkUndo: BulkUndo | null;
  undoBar: UndoBar | null;
  lastUndoBar: UndoBar | null;
};

const INITIAL: State = {
  query: "",
  includeOtherLists: false,
  editing: false,
  runningLowExpanded: false,
  hidden: {},
  folding: {},
  bulkUndo: null,
  undoBar: null,
  lastUndoBar: null,
};

type Timeout = ReturnType<typeof setTimeout>;

export function openBuyAgainSheet(
  queryClient: QueryClient,
  {
    listId,
    listName,
    viewer,
    now: openedAt = Temporal.Now.instant(),
    inUse,
  }: {
    listId: string;
    listName: string;
    viewer: PersonSummary;
    now?: Temporal.Instant;
    inUse?: () => boolean;
  },
): BuyAgainSheetOpening {
  const entry = listEntry(queryClient, listId, viewer);
  let state = INITIAL;
  let now = openedAt;
  const listeners = new Set<() => void>();
  const effectListeners = new Set<(effect: SheetEffect) => void>();
  const hides = pastBuyHides(queryClient, onHidesChange);

  let opened: OpeningOrder | null = null;
  let putOnList: Outcome[] = [];
  let settledBulkUndo: BulkUndo | null = null;
  let closed = false;
  let bulkTimer: Timeout | undefined;
  let undoBarTimer: Timeout | undefined;

  function set(patch: Partial<State>) {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }

  function emit(effect: SheetEffect) {
    for (const listener of effectListeners) listener(effect);
  }

  function announce(message: string) {
    emit({ kind: "announce", message });
  }

  function list(): ShoppingList | undefined {
    return queryClient.getQueryData(listQuery(listId).queryKey);
  }

  function name(): string {
    return list()?.name ?? listName;
  }

  function typedEntry(): Entry | null {
    const trimmed = state.query.trim();
    return trimmed ? parseEntry(trimmed) : null;
  }

  function leave() {
    if (inUse && !inUse()) set({});
  }

  function reorderUnlessInUse() {
    if (!inUse || inUse()) return;
    now = Temporal.Now.instant();
    opened = null;
  }

  function view(resultsFor: string = state.query): SheetView {
    reorderUnlessInUse();
    const current = list();
    const history = queryClient.getQueryData(historyQuery().queryKey) ?? [];
    const aisles = cachedAisles(queryClient, current);
    const buyAgain = buyAgainFor(history, current, listId, now, aisles);
    if (opened === null && buyAgain.loaded) {
      opened = openingOrder(buyAgain.browse(), current?.items ?? []);
    }

    const trimmedQuery = state.query.trim();
    const typed = typedEntry();
    const everything = buyAgain.browse({
      query: resultsFor.trim() ? parseEntry(resultsFor).name : "",
      includeOtherLists: state.includeOtherLists,
      stickyRunningLowOrder: opened?.runningLow,
      waitingAtOpen: opened?.waiting,
    });
    const shown = besideList(everything, resultsFor);
    const { catalog } = shown;
    const { openByKey, openCount } = waitingOn(current?.items);
    const toAdd = runningLowToAdd(catalog).filter((item) => !(itemKey(item.name) in state.hidden));
    const bulkUndo = shownBulkUndo(toAdd);

    return {
      listName: name(),
      loadingList: current === undefined,
      hasHistory: history.length > 0,
      query: state.query,
      trimmedQuery,
      resultsFor,
      typedQuantity: typed?.quantity ?? null,
      includeOtherLists: state.includeOtherLists,
      editing: state.editing,
      ...shown,
      openByKey,
      openCount,
      toAdd,
      runningLowCollapsed: runningLowCollapsed(toAdd, trimmedQuery),
      ...enterChoices(catalog, current, state.editing ? null : typed, openByKey, aisles),
      status: entry.status,
      hidden: state.hidden,
      folding: state.folding,
      bulkUndo,
      bulkUndoActive: bulkUndo !== null && !bulkUndo.undone,
      undoBar: state.undoBar,
      lastUndoBar: state.lastUndoBar,
    };
  }

  function besideList(
    everything: BuyAgainCatalog,
    resultsFor: string,
  ): Pick<SheetView, "catalog" | "allOnList"> {
    if (!inUse || !opened || resultsFor.trim() || state.editing)
      return { catalog: everything, allOnList: false };
    const catalog = withoutWaiting(everything, opened.waiting);
    return { catalog, allOnList: catalog.total === 0 && everything.total > 0 };
  }

  function runningLowCollapsed(toAdd: readonly BuyAgainCatalogItem[], trimmedQuery: string) {
    if (!opened?.allOnList || toAdd.length > 0) return false;
    return !state.runningLowExpanded && !state.editing && !trimmedQuery;
  }

  function shownBulkUndo(toAdd: readonly BuyAgainCatalogItem[]): BulkUndo | null {
    if (state.bulkUndo?.undone && toAdd.length >= 2) settledBulkUndo = state.bulkUndo;
    return state.bulkUndo === settledBulkUndo ? null : state.bulkUndo;
  }

  function report(outcome: Outcome) {
    const message = announcementFor(outcome, name());
    if (message) announce(message);
    if (outcome.kind === "added" || outcome.kind === "unticked") putOnList.push(outcome);
  }

  function alreadyThere(key: string, itemName: string) {
    emit({ kind: "flash", key });
    announce(`${itemName} is already on ${name()}`);
  }

  function tapWith(pastBuy: BuyAgainCatalogItem, typedQuantity: string | null) {
    if (!list()) return;
    dismissBulkUndo();
    const outcome =
      typedQuantity && entry.status(pastBuy.name) !== "unticked"
        ? entry.put({ name: pastBuy.name, quantity: typedQuantity }, { onClash: "settle" })
        : entry.tap(pastBuy.name, pastBuy.quantity);
    if (outcome.kind === "already-there") {
      alreadyThere(itemKey(pastBuy.name), outcome.item.name);
      return;
    }
    report(outcome);
  }

  function addTyped() {
    const typed = typedEntry();
    if (!list() || !typed?.name) return;
    const outcome = entry.put(typed, { onClash: "settle" });
    report(outcome);
    if (outcome.kind === "added") {
      showUndoBar({
        message: announcementFor(outcome, name()) ?? "",
        undo: () => {
          announce(
            entry.undo([outcome]) > 0
              ? `Took ${outcome.name} off ${name()}`
              : `${outcome.name} stays on ${name()}. Someone changed it since`,
          );
          hideUndoBar();
        },
      });
    }
    set({ query: "" });
  }

  function enter(resultsFor?: string) {
    const typed = typedEntry();
    const target = view(resultsFor).enter;
    if (!list() || !typed?.name || !target) return;
    if (target.kind === "item") {
      emit({ kind: "blur-search" });
      const key = itemKey(target.item.name);
      if (target.item.onList && !typed.quantity) {
        alreadyThere(key, target.item.name);
      } else {
        tapWith(target.item, typed.quantity);
      }
      set({ query: "" });
      emit({ kind: "reveal", key });
    } else if (target.kind === "add") {
      emit({ kind: "blur-search" });
      addTyped();
    } else {
      announce(`${target.count} past buys fit. Keep typing to pick one`);
      emit({ kind: "typing-hint", message: `${target.count} fit · keep typing` });
    }
  }

  function addAll(resultsFor?: string) {
    const shown = view(resultsFor);
    if (shown.bulkUndoActive && shown.bulkUndo) {
      shown.bulkUndo.undo();
      return;
    }
    if (!list() || shown.toAdd.length === 0) return;
    const all = entry.putAll(shown.toAdd);
    if (all.count === 0) return;
    putOnList.push(...all.outcomes);

    clearTimeout(bulkTimer);
    set({
      bulkUndo: {
        count: all.count,
        undo: () => {
          const taken = all.undo();
          const from = name();
          announce(
            taken === all.count
              ? `Took ${taken} back off ${from}`
              : `Took ${taken} of ${all.count} back off ${from}. Someone changed the others since`,
          );
          clearTimeout(bulkTimer);
          if (state.bulkUndo) set({ bulkUndo: { ...state.bulkUndo, undone: true } });
          bulkTimer = setTimeout(() => {
            if (state.bulkUndo?.undone) set({ bulkUndo: null });
            emit({ kind: "rescue-lost-focus" });
          }, UNDONE_FALLBACK_MS);
        },
      },
    });
    announce(`Added ${all.count} to ${name()}. Press the same button again to undo`);
    bulkTimer = setTimeout(() => {
      set({ bulkUndo: null });
      emit({ kind: "rescue-lost-focus" });
    }, UNDO_MS);
  }

  function dismissBulkUndo() {
    clearTimeout(bulkTimer);
    if (state.bulkUndo) set({ bulkUndo: null });
  }

  function showUndoBar(bar: UndoBar) {
    clearTimeout(undoBarTimer);
    set({ undoBar: bar, lastUndoBar: bar });
    undoBarTimer = setTimeout(() => {
      emit({ kind: "rescue-focus", from: "undo-bar" });
      set({ undoBar: null });
    }, UNDO_MS);
  }

  function hideUndoBar() {
    clearTimeout(undoBarTimer);
    emit({ kind: "rescue-focus", from: "undo-bar" });
    set({ undoBar: null });
  }

  function onHidesChange(rows: HiddenRows, event: HideEvent | null) {
    if (event?.kind === "folding") emit({ kind: "rescue-focus", from: { row: event.key } });
    set(rows);
    if (event?.kind === "hidden") {
      announce(`${event.name} hidden from Buy again. Undo is there for a few seconds`);
      emit({ kind: "focus-row", key: event.key, control: "undo" });
    } else if (event?.kind === "back") {
      announce(`${event.name} is back in Buy again`);
      emit({ kind: "focus-row", key: event.key, control: "hide" });
    }
  }

  return {
    listId,
    get now() {
      return now;
    },
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    snapshot: () => state,
    effects: (listener) => {
      effectListeners.add(listener);
      return () => effectListeners.delete(listener);
    },
    view,
    type: (text) => set({ query: text }),
    showOtherLists: (on) => set({ includeOtherLists: on }),
    expandRunningLow: () => set({ runningLowExpanded: true }),
    tap: (pastBuy) => tapWith(pastBuy, typedEntry()?.quantity ?? null),
    enter,
    addTyped,
    addAll,
    step: (item, delta) => {
      const next = stepQuantity(item.quantity ?? "", delta);
      if (next === null) return;
      runChange(queryClient, shoppingChanges.edit, {
        listId,
        itemId: item.id,
        changes: { quantity: next || null },
      }).catch(() => {});
    },
    setEditing: (on) => {
      if (!on && state.editing) hides.commitAll();
      set({ editing: on });
    },
    hide: hides.hide,
    undoHide: hides.undo,
    leave,
    commitHides: hides.commitAll,
    close: () => {
      if (closed) return;
      closed = true;
      hides.commitAll();
      clearTimeout(bulkTimer);
      clearTimeout(undoBarTimer);
      offerUndoAll(entry, putOnList, name());
      putOnList = [];
    },
  };
}
