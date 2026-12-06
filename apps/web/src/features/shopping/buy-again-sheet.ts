// One opening of the Buy again sheet, from open to close: what a tap, Enter or "Add all" puts on
// the list, what the sheet says about it, the Undo each of those offers, hiding past buys in Edit
// mode (buy-again-hides.ts), and the one Undo for everything when the sheet closes. What putting
// something on the list means is list-entry.ts's; this decides what the sheet shows and says about
// it. The sheet's component only draws `view()` and turns effects into focus, scrolling and
// highlights.
import type { QueryClient } from "@tanstack/react-query";

import { runChange } from "@/lib/offline-changes.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";

import { pastBuyHides, type HiddenRows, type HideEvent } from "./buy-again-hides.ts";
import {
  buyAgainFor,
  filterEnterTarget,
  runningLowToAdd,
  type BuyAgainCatalog,
  type BuyAgainCatalogItem,
  type FilterEnterTarget,
} from "./buy-again.ts";
import { findOnList, itemKey, parseEntry, type Entry } from "./item-entry.ts";
import { stepQuantity } from "./item-quantity.ts";
import { listEntry, offerUndoAll, type Outcome } from "./list-entry.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { historyQuery, listQuery } from "./shopping.queries.ts";
import { m } from "@/paraglide/messages.js";

/** How long the Undo in place of "Add all", and the "Added x · Undo" bar, stay */
export const UNDO_MS = 6_000;
/** How long "Add all" waits for undone items to come back before letting go of its Undo */
export const UNDONE_FALLBACK_MS = 1_000;

/** "Add all N" turned into Undo where it was, so focus and thumb stay put */
export type BulkUndo = {
  count: number;
  undo: () => void;
  /** Undo was pressed and the items are on their way back: keep the button (and its focus) */
  undone?: boolean;
};

/** The bar under the list after adding something new from the filter: what happened, and Undo */
export type UndoBar = {
  message: string;
  undo: () => void;
};

/**
 * What the sheet asks of the screen, which this module can't do itself. Focus moves keep keyboard
 * and screen-reader users in place when what they were on changes or goes away.
 */
export type SheetEffect =
  /** Say it in the live region */
  | { kind: "announce"; message: string }
  /** Focus the row's Undo (after hiding it) or its Hide button (after Undo) once it's drawn */
  | { kind: "focus-row"; key: string; control: "undo" | "hide" }
  /** If focus is inside the row or the Undo bar, which is about to go, park it on the list */
  | { kind: "rescue-focus"; from: { row: string } | "undo-bar" }
  /** If what had focus went away, put focus back on the list rather than the page */
  | { kind: "rescue-lost-focus" }
  /** Light up a row that was on the list already, so a tap visibly did nothing */
  | { kind: "flash"; key: string }
  /** Scroll to the row Enter changed and light it up once */
  | { kind: "reveal"; key: string }
  /** A short hint by the filter field, while Enter can't tell what was meant */
  | { kind: "typing-hint"; message: string }
  /** Enter acted: on a phone, close the keyboard so the result shows */
  | { kind: "blur-search" };

/** The quick add card: add exactly what was typed */
export type AddTyped = {
  name: string;
  quantity: string | null;
  /** The list's item with that name, waiting or ticked */
  existing: ShoppingItem | undefined;
  /** Enter would add it */
  enterTarget: boolean;
};

/** Everything the sheet draws */
export type SheetView = {
  listName: string;
  /** The list hasn't loaded yet */
  loadingList: boolean;
  /** The household has bought something before, so Edit mode has something to hide */
  hasHistory: boolean;
  query: string;
  trimmedQuery: string;
  /** The filter text the results follow; pass it back to `enter` and `addAll` */
  resultsFor: string;
  /** The amount in what's typed ("3 milk"), which a tap uses */
  typedQuantity: string | null;
  includeOtherLists: boolean;
  editing: boolean;
  catalog: BuyAgainCatalog;
  /** Waiting items by item key */
  openByKey: ReadonlyMap<string, ShoppingItem>;
  /** Items waiting on the list, as the list page counts them */
  openCount: number;
  /** What "Add all" adds; the dock counts the same, less rows being hidden */
  toAdd: readonly BuyAgainCatalogItem[];
  /** Everything running low was waiting already when the sheet opened: fold the card to a line */
  runningLowCollapsed: boolean;
  /** What Enter would act on right now */
  enter: FilterEnterTarget | null;
  /** The row Enter would change, to highlight before it's pressed */
  enterKey: string | null;
  addTyped: AddTyped | null;
  /** Whether this visit to the list added or unticked it (see list-entry.ts) */
  status: (name: string) => "added" | "unticked" | null;
  /** Rows hidden in Edit mode, showing "Hidden · Undo" */
  hidden: HiddenRows["hidden"];
  /** Hidden rows folding away */
  folding: HiddenRows["folding"];
  bulkUndo: BulkUndo | null;
  bulkUndoActive: boolean;
  undoBar: UndoBar | null;
  /** The last Undo bar shown, kept while it folds away */
  lastUndoBar: UndoBar | null;
};

export type BuyAgainSheetOpening = {
  readonly listId: string;
  /** When Running low is judged, for the whole opening */
  readonly now: Temporal.Instant;
  /** Calls `onChange` whenever `snapshot()` changes; returns the unsubscribe */
  subscribe: (onChange: () => void) => () => void;
  /** Changes whenever what this opening holds changes (not the list or history: follow those) */
  snapshot: () => { readonly query: string };
  /** Hears the effects; returns the unsubscribe. Effects with nobody listening are dropped. */
  effects: (listener: (effect: SheetEffect) => void) => () => void;
  /**
   * What to draw. `resultsFor` is the filter text the results follow, which may lag what's typed;
   * what's typed by default.
   */
  view: (resultsFor?: string) => SheetView;
  /** The filter field */
  type: (text: string) => void;
  showOtherLists: (on: boolean) => void;
  expandRunningLow: () => void;
  /** A tap on a past buy's row: puts it on the list, with the typed amount if any, or takes back */
  tap: (pastBuy: BuyAgainCatalogItem) => void;
  /** Enter in the filter: does what the view for `resultsFor` showed it would */
  enter: (resultsFor?: string) => void;
  /** Adds exactly what was typed */
  addTyped: () => void;
  /**
   * "Add all N" running low, as the view for `resultsFor` showed them; pressed again while it
   * shows Undo, takes them back
   */
  addAll: (resultsFor?: string) => void;
  step: (item: ShoppingItem, delta: 1 | -1) => void;
  /** Edit mode on or off. Off forgets the hidden rows straight away. */
  setEditing: (on: boolean) => void;
  hide: (pastBuy: BuyAgainCatalogItem) => void;
  undoHide: (key: string) => void;
  /** Forgets every hidden row now, e.g. when the page is hidden or goes away */
  commitHides: () => void;
  /** The sheet closed: forgets hidden rows, and offers one Undo for what it put on the list */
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

/**
 * Opens the Buy again sheet on `listId`, as `viewer`. `listName` is said until the list loads;
 * after that, the list's own name. Running low is judged at `now` for the whole opening, so rows
 * never reshuffle while someone is picking.
 */
export function openBuyAgainSheet(
  queryClient: QueryClient,
  {
    listId,
    listName,
    viewer,
    now = Temporal.Now.instant(),
  }: { listId: string; listName: string; viewer: PersonSummary; now?: Temporal.Instant },
): BuyAgainSheetOpening {
  const entry = listEntry(queryClient, listId, viewer);
  let state = INITIAL;
  const listeners = new Set<() => void>();
  const effectListeners = new Set<(effect: SheetEffect) => void>();
  const hides = pastBuyHides(queryClient, onHidesChange);

  /**
   * Which rows are running low, frozen once the list and history have loaded, so tapping never
   * moves a row (or the rows paired with it) between "Running low" and the aisles
   */
  let runningLowOrder: RunningLowOrder | null = null;
  /** What this opening put on the list, for one Undo when it closes */
  let putOnList: Outcome[] = [];
  /** An undone "Add all" whose items are back, so the button is "Add all N" again for good */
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

  // --- What's shown -----------------------------------------------------------------------------

  function view(resultsFor: string = state.query): SheetView {
    const current = list();
    const history = queryClient.getQueryData(historyQuery().queryKey) ?? [];
    const buyAgain = buyAgainFor(history, current, listId, now);
    if (runningLowOrder === null && buyAgain.loaded) {
      runningLowOrder = runningLowOrderOf(buyAgain.browse());
    }

    const trimmedQuery = state.query.trim();
    const typed = typedEntry();
    const catalog = buyAgain.browse({
      query: resultsFor.trim() ? parseEntry(resultsFor).name : "",
      includeOtherLists: state.includeOtherLists,
      stickyRunningLowOrder: runningLowOrder?.keys,
    });
    const { openByKey, openCount } = waitingOn(current);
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
      catalog,
      openByKey,
      openCount,
      toAdd,
      runningLowCollapsed: runningLowCollapsed(toAdd, trimmedQuery),
      ...enterChoices(catalog, current, state.editing ? null : typed, openByKey),
      status: entry.status,
      hidden: state.hidden,
      folding: state.folding,
      bulkUndo,
      bulkUndoActive: bulkUndo !== null && !bulkUndo.undone,
      undoBar: state.undoBar,
      lastUndoBar: state.lastUndoBar,
    };
  }

  /**
   * When everything running low was already waiting as the sheet opened, the card has nothing to
   * act on: fold it to one line so the past buys you can still add lead the sheet
   */
  function runningLowCollapsed(toAdd: readonly BuyAgainCatalogItem[], trimmedQuery: string) {
    if (!runningLowOrder?.allOnList || toAdd.length > 0) return false;
    return !state.runningLowExpanded && !state.editing && !trimmedQuery;
  }

  /** Once undone items are back, "Add all N" stands on its own again */
  function shownBulkUndo(toAdd: readonly BuyAgainCatalogItem[]): BulkUndo | null {
    if (state.bulkUndo?.undone && toAdd.length >= 2) settledBulkUndo = state.bulkUndo;
    return state.bulkUndo === settledBulkUndo ? null : state.bulkUndo;
  }

  // --- Putting things on the list ---------------------------------------------------------------

  /** Says what happened, and keeps what closing the sheet can offer to take back */
  function report(outcome: Outcome) {
    const message = announcementFor(outcome, name());
    if (message) announce(message);
    if (outcome.kind === "added" || outcome.kind === "unticked") putOnList.push(outcome);
  }

  /** The row was on the list before this visit: light it up and say so, rather than delete it */
  function alreadyThere(key: string, itemName: string) {
    emit({ kind: "flash", key });
    announce(m.shopping_already_on({ name: itemName, list: name() }));
  }

  function tapWith(pastBuy: BuyAgainCatalogItem, typedQuantity: string | null) {
    if (!list()) return;
    dismissBulkUndo();
    // A typed amount ("3 milk") always means "make it 3", never "take it off", except on an item
    // this visit unticked, where a second tap ticks it back
    const outcome =
      typedQuantity && entry.status(pastBuy.name) !== "unticked"
        ? entry.put({ name: pastBuy.name, quantity: typedQuantity }, { onClash: "settle" })
        : entry.tap(pastBuy.name, pastBuy.quantity);
    if (outcome.kind === "already-there") {
      // Already on the list before this sheet opened (possibly a housemate's): never delete on a
      // stray tap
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
      // A new item has no row here yet, so say so where you can see it, with a way back
      showUndoBar({
        message: announcementFor(outcome, name()) ?? "",
        undo: () => {
          announce(
            entry.undo([outcome]) > 0
              ? m.shopping_took_off({ name: outcome.name, list: name() })
              : m.shopping_stays_on({ name: outcome.name, list: name() }),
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
      announce(m.buy_again_past_buys_fit({ count: target.count }));
      emit({ kind: "typing-hint", message: m.buy_again_fit_hint({ count: target.count }) });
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
              ? m.shopping_took_back_all({ count: taken, list: from })
              : m.shopping_took_back_some({ taken, count: all.count, list: from }),
          );
          // The items come back a moment later; until then the button stays, showing "Add all N",
          // so it never unmounts under the focus that pressed it
          clearTimeout(bulkTimer);
          if (state.bulkUndo) set({ bulkUndo: { ...state.bulkUndo, undone: true } });
          // Fallback if they never come back (e.g. a housemate added them meanwhile); never
          // clears a newer "Add all N" press
          bulkTimer = setTimeout(() => {
            if (state.bulkUndo?.undone) set({ bulkUndo: null });
            emit({ kind: "rescue-lost-focus" });
          }, UNDONE_FALLBACK_MS);
        },
      },
    });
    announce(m.buy_again_added_all({ count: all.count, list: name() }));
    bulkTimer = setTimeout(() => {
      set({ bulkUndo: null });
      // If nothing's left to add, the button goes with it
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

  // --- Hiding past buys (buy-again-hides.ts) ----------------------------------------------------

  function onHidesChange(rows: HiddenRows, event: HideEvent | null) {
    // Before the row changes, so focus can leave what's about to go
    if (event?.kind === "folding") emit({ kind: "rescue-focus", from: { row: event.key } });
    set(rows);
    if (event?.kind === "hidden") {
      announce(m.buy_again_hidden({ name: event.name }));
      emit({ kind: "focus-row", key: event.key, control: "undo" });
    } else if (event?.kind === "back") {
      announce(m.buy_again_back({ name: event.name }));
      emit({ kind: "focus-row", key: event.key, control: "hide" });
    }
  }

  return {
    listId,
    now,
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
      // Failures roll back and say so themselves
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
    commitHides: hides.commitAll,
    close: () => {
      if (closed) return;
      closed = true;
      hides.commitAll();
      clearTimeout(bulkTimer);
      clearTimeout(undoBarTimer);
      // Closing the sheet hides what it did, so offer to take back what's still there
      offerUndoAll(entry, putOnList, name());
      putOnList = [];
    },
  };
}

type RunningLowOrder = { keys: string[]; allOnList: boolean };

/** What's still to add leads; rows already on the list go last (and stay put after that) */
function runningLowOrderOf({ runningLow }: BuyAgainCatalog): RunningLowOrder {
  return {
    keys: [
      ...runningLow.filter((item) => !item.onList),
      ...runningLow.filter((item) => item.onList),
    ].map((item) => itemKey(item.name)),
    allOnList: runningLow.length > 0 && runningLow.every((item) => item.onList),
  };
}

/** The list's waiting items by item key, and how many items wait (as the list page counts them) */
function waitingOn(list: ShoppingList | undefined) {
  const openByKey = new Map<string, ShoppingItem>();
  let openCount = 0;
  for (const item of list?.items ?? []) {
    if (item.checked) continue;
    openCount++;
    const key = itemKey(item.name);
    if (!openByKey.has(key)) openByKey.set(key, item);
  }
  return { openByKey, openCount };
}

/**
 * What Enter acts on for what's typed (null while editing), the row it would change, and the card
 * that adds exactly what was typed
 */
function enterChoices(
  catalog: BuyAgainCatalog,
  current: ShoppingList | undefined,
  typed: Entry | null,
  openByKey: ReadonlyMap<string, ShoppingItem>,
): Pick<SheetView, "enter" | "enterKey" | "addTyped"> {
  if (!current || !typed?.name) return { enter: null, enterKey: null, addTyped: null };
  const target = filterEnterTarget(
    catalog.sections.flatMap((section) => section.items),
    typed.name,
  );
  const typedOnList = findOnList(current.items, typed.name);
  // Already waiting with the amount typed (or none typed), so Enter would only say so
  const waitingAsTyped = (item: ShoppingItem | undefined) =>
    item !== undefined && !item.checked && (!typed.quantity || typed.quantity === item.quantity);
  const targetKey = target.kind === "item" ? itemKey(target.item.name) : null;
  return {
    enter: target,
    // Only mark what Enter would change: a highlight would promise an action that doesn't happen
    enterKey: targetKey !== null && !waitingAsTyped(openByKey.get(targetKey)) ? targetKey : null,
    // Offer adding exactly what was typed whenever no past buy has that name
    addTyped:
      targetKey === itemKey(typed.name)
        ? null
        : {
            name: typed.name,
            quantity: typed.quantity,
            existing: typedOnList,
            enterTarget: target.kind === "add" && !waitingAsTyped(typedOnList),
          },
  };
}

/** What the sheet says out loud after putting something on the list, or taking it back */
function announcementFor(outcome: Outcome, listName: string): string | null {
  switch (outcome.kind) {
    case "added":
      return outcome.quantity
        ? m.shopping_added_amount_to({
            quantity: outcome.quantity,
            name: outcome.name,
            list: listName,
          })
        : m.shopping_added_to({ name: outcome.name, list: listName });
    case "unticked":
      return m.shopping_back_on({ name: outcome.item.name, list: listName });
    case "amount-set":
      return m.shopping_set_to({ name: outcome.item.name, amount: outcome.amount });
    case "already-there":
      return m.shopping_already_on({ name: outcome.item.name, list: listName });
    case "taken-off":
      return m.shopping_took_off({ name: outcome.name, list: listName });
    case "ticked-again":
      return m.shopping_ticked_again({ name: outcome.item.name });
    case "clash":
      return null;
  }
}
