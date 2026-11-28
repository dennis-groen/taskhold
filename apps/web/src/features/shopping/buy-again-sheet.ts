// One opening of the Buy again sheet, from open to close: what a tap, Enter or "Add all" puts on
// the list, what the sheet says about it, the Undo each of those offers, hiding past buys in Edit
// mode, and the one Undo for everything when the sheet closes. What putting something on the list
// means is list-entry.ts's; this decides what the sheet shows and says about it. The sheet's
// component only draws `view()` and turns effects into focus, scrolling and highlights.
import type { QueryClient } from "@tanstack/react-query";

import { runChange } from "@/lib/offline-changes.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";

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
import { listEntry, type Outcome } from "./list-entry.ts";
import { offerUndoAll } from "./list-entry.hooks.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { historyQuery, listQuery } from "./shopping.queries.ts";

/** How long a hidden row's "Hidden · Undo" stays before the past buy is forgotten */
export const HIDE_UNDO_MS = 5_000;
/** How long the Undo in place of "Add all", and the "Added x · Undo" bar, stay */
export const UNDO_MS = 6_000;
/** How long a hidden row takes to fold away; matches the row's grid-rows transition */
export const FOLD_MS = 200;
/** How long "Add all" waits for undone items to come back before letting go of its Undo */
const UNDONE_FALLBACK_MS = 1_000;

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
  hidden: Readonly<Record<string, true>>;
  /** Hidden rows folding away */
  folding: Readonly<Record<string, true>>;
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
  /** What to draw. `resultsFor` is the filter text the results follow, which may lag what's typed. */
  view: (resultsFor?: string) => SheetView;
  /** The filter field */
  type: (text: string) => void;
  showOtherLists: (on: boolean) => void;
  expandRunningLow: () => void;
  /** A tap on a past buy's row: puts it on the list, with the typed amount if any, or takes back */
  tap: (pastBuy: BuyAgainCatalogItem) => void;
  /** Enter in the filter: does what the sheet shows it will */
  enter: () => void;
  /** Adds exactly what was typed */
  addTyped: () => void;
  /** "Add all N" running low; pressed again while it shows Undo, takes them back */
  addAll: () => void;
  step: (item: ShoppingItem, delta: 1 | -1) => void;
  /** Edit mode on or off. Off forgets the hidden rows straight away. */
  edit: (on: boolean) => void;
  hide: (pastBuy: BuyAgainCatalogItem) => void;
  undoHide: (key: string) => void;
  /** Forgets every hidden row now, e.g. when the page is hidden or goes away */
  commitHides: () => void;
  /** The sheet closed: forgets hidden rows, and offers one Undo for what it put on the list */
  close: () => void;
};

type State = {
  query: string;
  includeOtherLists: boolean;
  editing: boolean;
  runningLowExpanded: boolean;
  hidden: Readonly<Record<string, true>>;
  folding: Readonly<Record<string, true>>;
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

  /**
   * Which rows are running low, frozen once the list and history have loaded, so tapping never
   * moves a row (or the rows paired with it) between "Running low" and the aisles
   */
  let sticky: { order: string[]; allOnList: boolean } | null = null;
  /** What this opening put on the list, for one Undo when it closes */
  let puts: Outcome[] = [];
  /** The filter text the last view's results followed, so Enter does what was shown */
  let shownFor = "";
  let closed = false;

  // Hidden rows while their Undo shows, then while they fold away, with the spellings to forget
  const hiding = new Map<string, { name: string; variants: string[]; timer: Timeout }>();
  const folding = new Map<string, { variants: string[]; timer: Timeout }>();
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

  function typed(): Entry | null {
    const trimmed = state.query.trim();
    return trimmed ? parseEntry(trimmed) : null;
  }

  // --- What's shown -----------------------------------------------------------------------------

  function view(resultsFor: string = state.query): SheetView {
    shownFor = resultsFor;
    const current = list();
    const history = queryClient.getQueryData(historyQuery().queryKey) ?? [];
    const buyAgain = buyAgainFor(history, current, listId, now);

    if (sticky === null && buyAgain.loaded) {
      const initial = buyAgain.browse();
      // What's still to add leads; rows already on the list go last (and stay put after that)
      sticky = {
        order: [
          ...initial.runningLow.filter((item) => !item.onList),
          ...initial.runningLow.filter((item) => item.onList),
        ].map((item) => itemKey(item.name)),
        allOnList: initial.runningLow.length > 0 && initial.runningLow.every((item) => item.onList),
      };
    }

    const trimmedQuery = state.query.trim();
    const parsed = typed();
    const parsedResults = resultsFor.trim() ? parseEntry(resultsFor) : null;
    const catalog = buyAgain.browse({
      query: parsedResults?.name ?? "",
      includeOtherLists: state.includeOtherLists,
      stickyRunningLowOrder: sticky?.order,
    });

    const openByKey = new Map<string, ShoppingItem>();
    for (const item of current?.items ?? []) {
      if (item.checked) continue;
      const key = itemKey(item.name);
      if (!openByKey.has(key)) openByKey.set(key, item);
    }
    // Items, not names, so it matches the count on the list page
    const openCount = current?.items.filter((item) => !item.checked).length ?? 0;
    const toAdd = runningLowToAdd(catalog).filter((item) => !(itemKey(item.name) in state.hidden));

    const target =
      trimmedQuery && parsed?.name && !state.editing && current
        ? filterEnterTarget(
            catalog.sections.flatMap((section) => section.items),
            parsed.name,
          )
        : null;
    const typedOnList =
      target && parsed?.name && current ? findOnList(current.items, parsed.name) : undefined;
    // Only mark what Enter would change: on an item already waiting with the same amount, Enter
    // just says so, and a highlight would promise an action that doesn't happen
    const enterChangesItem =
      target?.kind === "item" &&
      !(
        target.item.onList &&
        (!parsed?.quantity ||
          parsed.quantity === openByKey.get(itemKey(target.item.name))?.quantity)
      );
    const enterAddsTyped =
      target?.kind === "add" &&
      !(
        typedOnList &&
        !typedOnList.checked &&
        (!parsed?.quantity || parsed.quantity === typedOnList.quantity)
      );
    // Offer adding exactly what was typed whenever no past buy has that name
    const showAddTyped =
      target !== null &&
      parsed?.name !== undefined &&
      !(target.kind === "item" && itemKey(target.item.name) === itemKey(parsed.name));

    // Once undone items are back, "Add all N" stands on its own again
    const bulkUndo = state.bulkUndo?.undone && toAdd.length >= 2 ? null : state.bulkUndo;

    return {
      listName: name(),
      loadingList: current === undefined,
      hasHistory: history.length > 0,
      query: state.query,
      trimmedQuery,
      typedQuantity: parsed?.quantity ?? null,
      includeOtherLists: state.includeOtherLists,
      editing: state.editing,
      catalog,
      openByKey,
      openCount,
      toAdd,
      // On a visit where everything running low is already waiting, the card has nothing to act
      // on: fold it to one line so the past buys you can still add lead the sheet
      runningLowCollapsed:
        (sticky?.allOnList ?? false) &&
        toAdd.length === 0 &&
        !state.runningLowExpanded &&
        !state.editing &&
        !trimmedQuery,
      enter: target,
      enterKey: target?.kind === "item" && enterChangesItem ? itemKey(target.item.name) : null,
      addTyped:
        showAddTyped && parsed?.name
          ? {
              name: parsed.name,
              quantity: parsed.quantity,
              existing: typedOnList,
              enterTarget: enterAddsTyped,
            }
          : null,
      status: entry.status,
      hidden: state.hidden,
      folding: state.folding,
      bulkUndo,
      bulkUndoActive: bulkUndo !== null && !bulkUndo.undone,
      undoBar: state.undoBar,
      lastUndoBar: state.lastUndoBar,
    };
  }

  // --- Putting things on the list ---------------------------------------------------------------

  /** Says what happened, and keeps what closing the sheet can offer to take back */
  function report(outcome: Outcome) {
    const message = said(outcome, name());
    if (message) announce(message);
    if (outcome.kind === "added" || outcome.kind === "unticked") puts.push(outcome);
  }

  /** The row was on the list before this visit: light it up and say so, rather than delete it */
  function alreadyThere(key: string, itemName: string) {
    emit({ kind: "flash", key });
    announce(`${itemName} is already on ${name()}`);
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
    const parsed = typed();
    if (!list() || !parsed?.name) return;
    const outcome = entry.put(parsed, { onClash: "settle" });
    report(outcome);
    if (outcome.kind === "added") {
      // A new item has no row here yet, so say so where you can see it, with a way back
      showUndoBar({
        message: said(outcome, name()) ?? "",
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

  function enter() {
    const parsed = typed();
    if (!list() || !parsed?.name) return;
    const target = view(shownFor).enter;
    if (!target) return;
    if (target.kind === "item") {
      emit({ kind: "blur-search" });
      const key = itemKey(target.item.name);
      if (target.item.onList && !parsed.quantity) {
        alreadyThere(key, target.item.name);
      } else {
        tapWith(target.item, parsed.quantity);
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

  function addAll() {
    const shown = view(shownFor);
    if (shown.bulkUndoActive && shown.bulkUndo) {
      shown.bulkUndo.undo();
      return;
    }
    if (!list() || shown.toAdd.length === 0) return;
    const all = entry.putAll(shown.toAdd);
    if (all.count === 0) return;
    puts.push(...all.outcomes);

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
    announce(`Added ${all.count} to ${name()}. Press the same button again to undo`);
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

  // --- Hiding past buys -------------------------------------------------------------------------

  function forget(variants: string[]) {
    // Failures roll back and say so themselves
    if (variants.length > 0) {
      runChange(queryClient, shoppingChanges.forgetHistory, { names: variants }).catch(() => {});
    }
  }

  /** Forget a folding row now and drop its fold, so a rolled-back hide comes back visible */
  function finishFold(key: string) {
    const fold = folding.get(key);
    if (!fold) return;
    clearTimeout(fold.timer);
    folding.delete(key);
    forget(fold.variants);
    set({ folding: without(state.folding, key) });
  }

  /** Commit one hide: fold the row away, then forget the past buy once the fold has played */
  function commitHide(key: string) {
    const held = hiding.get(key);
    if (!held) return;
    clearTimeout(held.timer);
    hiding.delete(key);
    emit({ kind: "rescue-focus", from: { row: key } });
    set({ hidden: without(state.hidden, key), folding: { ...state.folding, [key]: true } });
    folding.set(key, {
      variants: held.variants,
      timer: setTimeout(() => finishFold(key), FOLD_MS),
    });
  }

  function commitHides() {
    if (hiding.size > 0) {
      for (const held of hiding.values()) {
        clearTimeout(held.timer);
        forget(held.variants);
      }
      hiding.clear();
      set({ hidden: {} });
    }
    for (const key of folding.keys()) finishFold(key);
  }

  function hide(pastBuy: BuyAgainCatalogItem) {
    const key = itemKey(pastBuy.name);
    clearTimeout(hiding.get(key)?.timer);
    hiding.set(key, {
      name: pastBuy.name,
      variants: pastBuy.variants,
      timer: setTimeout(() => commitHide(key), HIDE_UNDO_MS),
    });
    set({ hidden: { ...state.hidden, [key]: true } });
    announce(`${pastBuy.name} hidden from Buy again. Undo is there for a few seconds`);
    emit({ kind: "focus-row", key, control: "undo" });
  }

  function undoHide(key: string) {
    const held = hiding.get(key);
    if (!held) return;
    clearTimeout(held.timer);
    hiding.delete(key);
    set({ hidden: without(state.hidden, key) });
    announce(`${held.name} is back in Buy again`);
    emit({ kind: "focus-row", key, control: "hide" });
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
    tap: (pastBuy) => tapWith(pastBuy, typed()?.quantity ?? null),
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
    edit: (on) => {
      if (!on && state.editing) commitHides();
      set({ editing: on });
    },
    hide,
    undoHide,
    commitHides,
    close: () => {
      if (closed) return;
      closed = true;
      commitHides();
      clearTimeout(bulkTimer);
      clearTimeout(undoBarTimer);
      // Closing the sheet hides what it did, so offer to take back what's still there
      offerUndoAll(entry, puts, name());
      puts = [];
    },
  };
}

type Timeout = ReturnType<typeof setTimeout>;

function without(record: Readonly<Record<string, true>>, key: string) {
  const next = { ...record };
  delete next[key];
  return next;
}

/** What the sheet says out loud after putting something on the list, or taking it back */
function said(outcome: Outcome, listName: string): string | null {
  switch (outcome.kind) {
    case "added":
      return `Added ${outcome.quantity ? `${outcome.quantity} ` : ""}${outcome.name} to ${listName}`;
    case "unticked":
      return `${outcome.item.name} is back on ${listName}`;
    case "amount-set":
      return `${outcome.item.name} set to ${outcome.amount}`;
    case "already-there":
      return `${outcome.item.name} is already on ${listName}`;
    case "taken-off":
      return `Took ${outcome.name} off ${listName}`;
    case "ticked-again":
      return `${outcome.item.name} ticked off again`;
    default:
      return null;
  }
}
