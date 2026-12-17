// Putting something on a shopping list, from wherever it's asked for: the dock's field and chips,
// the chips on the list and the overview, and the Buy again sheet. One place decides what that
// means when the list has it already, remembers what was added or unticked on this visit (so a
// second tap takes it back and "✓ Added" chips stay put) and which clash card is open, and takes a
// group of them back as one Undo. Components only show the outcome and the open clash.
import type { QueryClient } from "@tanstack/react-query";

import { inform, offerUndo } from "@/lib/feedback.ts";
import { runChange, type Change } from "@/lib/offline-changes.ts";
import { summaryOf, type PersonSummary } from "@/lib/shared-with.ts";

import { findOnList, itemKey, type Entry } from "./item-entry.ts";
import { stepQuantity } from "./item-quantity.ts";
import type { ShoppingItem } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { listQuery } from "./shopping.queries.ts";

/** What putting something on the list did, or, for a clash, what it could do */
export type Outcome =
  /** It wasn't on the list, so it is now */
  | { kind: "added"; itemId: string; name: string; quantity: string | null }
  /** It was ticked and is waiting again; `amount` is the new amount, when it changed too */
  | { kind: "unticked"; item: ShoppingItem; amount: string | null }
  /** It was waiting with another amount */
  | { kind: "amount-set"; item: ShoppingItem; amount: string }
  /** It's waiting already, as asked */
  | { kind: "already-there"; item: ShoppingItem }
  /** The list has it already, and the caller asks the person what to do (see `settle`) */
  | { kind: "clash"; item: ShoppingItem; entry: Entry; nextAmount: string | null }
  /** A second tap took back what this visit added */
  | { kind: "taken-off"; itemId: string; name: string }
  /** A second tap ticked back what this visit unticked, for whoever had ticked it */
  | { kind: "ticked-again"; item: ShoppingItem };

export type Clash = Extract<Outcome, { kind: "clash" }>;

/** How a clash is settled: put it back on the list, change its amount, or add another item */
export type ClashChoice = "untick" | "set-amount" | "add-another";

export type PutOptions = {
  /**
   * When the list has it already: "ask" returns a clash for the person to settle; "settle" acts
   * straight away (unticks a ticked item, or changes a waiting item's amount to a different one
   * asked for, else leaves it be)
   */
  onClash: "ask" | "settle";
  /** The amount to add it with when the entry gives none. Never changes an item already there. */
  usualQuantity?: string | null;
};

export type ListEntry = {
  put: (entry: Entry, options: PutOptions) => Outcome;
  /** Puts each on the list, settling clashes. Undo takes back every one of them. */
  putAll: (entries: readonly { name: string; quantity: string | null }[]) => {
    count: number;
    outcomes: Outcome[];
    undo: () => number;
  };
  /** Settles a clash the person was asked about, and closes the clash card */
  settle: (clash: Clash, choice: ClashChoice) => Outcome;
  /**
   * The clash card that's open on this visit, judged on the item as it is now (a housemate may
   * have ticked it or changed its amount); null when none is, or the item has left the list. An
   * asking `put` or `tap` opens it on a clash and closes it otherwise.
   */
  clash: () => Clash | null;
  /** Closes the clash card, as typing something new does */
  dismissClash: () => void;
  /** Takes back what this visit added or unticked; null when it did neither */
  takeBack: (name: string) => Outcome | null;
  /**
   * A tap on a chip or a row: takes back what this visit did to it, or else puts it on the list
   * with its usual amount, settling a clash unless asked to ask
   */
  tap: (name: string, usualQuantity: string | null, onClash?: PutOptions["onClash"]) => Outcome;
  /** Whether this visit added or unticked it, and it's still waiting */
  status: (name: string) => "added" | "unticked" | null;
  /** The items this visit added that are still waiting */
  addedIds: () => ReadonlySet<string>;
  /**
   * What undo would still take back: one outcome per item, leaving anything someone has changed
   * since (a housemate ticked it, changed its amount, or it's gone). For saying how many first.
   */
  undoable: (outcomes: readonly Outcome[]) => Outcome[];
  /** Takes back the undoable outcomes. Returns how many it took back. */
  undo: (outcomes: readonly Outcome[]) => number;
  /**
   * Keeps this list's memory while held. The memory goes when the last holder lets go: a visit to
   * the list ends. Returns the release.
   */
  hold: () => () => void;
};

/** The amount "Make it …" offers for `item`, or null when there's nothing to offer */
export function nextAmount(item: ShoppingItem, entry: Entry): string | null {
  if (item.checked) return null;
  if (entry.quantity) return entry.quantity === item.quantity ? null : entry.quantity;
  return stepQuantity(item.quantity ?? "", 1) || null;
}

/** Putting things on one list, as `viewer` */
export function listEntry(
  queryClient: QueryClient,
  listId: string,
  viewer: PersonSummary,
): ListEntry {
  const store = storeFor(queryClient);
  const by = summaryOf(viewer);

  function items(): readonly ShoppingItem[] | undefined {
    return queryClient.getQueryData(listQuery(listId).queryKey)?.items;
  }

  function itemById(id: string): ShoppingItem | undefined {
    return items()?.find((item) => item.id === id);
  }

  function run<Vars>(change: Change<Vars>, vars: Vars) {
    // Failures roll back and say so themselves
    runChange(queryClient, change, vars).catch(() => {});
  }

  function add(name: string, quantity: string | null): Outcome {
    const id = crypto.randomUUID();
    run(shoppingChanges.add, { listId, id, name, quantity, by });
    store.write(listId, (memory) => ({
      ...memory,
      added: new Map(memory.added).set(itemKey(name), id),
    }));
    return { kind: "added", itemId: id, name, quantity };
  }

  function untick(item: ShoppingItem, amount: string | null): Outcome {
    run(shoppingChanges.toggle, { listId, itemId: item.id, checked: false, by });
    if (amount !== null) {
      run(shoppingChanges.edit, { listId, itemId: item.id, changes: { quantity: amount } });
    }
    store.write(listId, (memory) => ({
      ...memory,
      unticked: new Map(memory.unticked).set(itemKey(item.name), {
        id: item.id,
        checkedBy: item.checkedBy,
      }),
    }));
    return { kind: "unticked", item, amount };
  }

  function setAmount(item: ShoppingItem, amount: string): Outcome {
    run(shoppingChanges.edit, { listId, itemId: item.id, changes: { quantity: amount } });
    return { kind: "amount-set", item, amount };
  }

  function settleExisting(item: ShoppingItem, asked: string | null): Outcome {
    const different = asked !== null && asked !== item.quantity ? asked : null;
    if (item.checked) return untick(item, different);
    if (different !== null) return setAmount(item, different);
    return { kind: "already-there", item };
  }

  function forget(name: string) {
    const key = itemKey(name);
    store.write(listId, (memory) => {
      if (!memory.added.has(key) && !memory.unticked.has(key)) return memory;
      const added = new Map(memory.added);
      const unticked = new Map(memory.unticked);
      added.delete(key);
      unticked.delete(key);
      return { ...memory, added, unticked };
    });
  }

  /** What this visit did to the item at `key`, while that item is still waiting */
  function remembered(
    key: string,
  ):
    | { kind: "added"; id: string }
    | { kind: "unticked"; item: ShoppingItem; checkedBy: PersonSummary | null }
    | null {
    const memory = store.read(listId);
    const list = items();
    const addedId = memory.added.get(key);
    if (addedId !== undefined) {
      const item = list?.find((candidate) => candidate.id === addedId);
      // Not on the list yet while its add waits behind a refetch; not cached at all on the overview
      if (item ? !item.checked : list === undefined || waitingAddIds().has(addedId)) {
        return { kind: "added", id: addedId };
      }
    }
    const unticked = memory.unticked.get(key);
    if (unticked !== undefined) {
      const item = list?.find((candidate) => candidate.id === unticked.id);
      if (item && !item.checked) return { kind: "unticked", item, checkedBy: unticked.checkedBy };
    }
    return null;
  }

  function waitingAddIds(): Set<string> {
    return new Set(
      queryClient
        .getMutationCache()
        .findAll({ mutationKey: shoppingChanges.add.key, status: "pending" })
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- saved by this change
        .map((mutation) => (mutation.state.variables as { id: string }).id),
    );
  }

  /** Only asking opens or closes the clash card: settling straight away leaves it as it is */
  function recorded(outcome: Outcome, onClash: PutOptions["onClash"]): Outcome {
    if (onClash === "ask") openClash(outcome.kind === "clash" ? outcome : null);
    return outcome;
  }

  function openClash(clash: Clash | null) {
    store.write(listId, (memory) => (memory.clash === clash ? memory : { ...memory, clash }));
  }

  function put(entry: Entry, options: PutOptions): Outcome {
    return recorded(putting(entry, options), options.onClash);
  }

  function putting(entry: Entry, { onClash, usualQuantity = null }: PutOptions): Outcome {
    const list = items();
    const existing = list && findOnList(list, entry.name);
    if (!existing) return add(entry.name, entry.quantity ?? usualQuantity);
    if (onClash === "ask") {
      // Asking, the usual amount is what the person picked: "Make it …" offers it, and another
      // item gets it
      const asked = { name: entry.name, quantity: entry.quantity ?? usualQuantity };
      return {
        kind: "clash",
        item: existing,
        entry: asked,
        nextAmount: nextAmount(existing, asked),
      };
    }
    return settleExisting(existing, entry.quantity);
  }

  /** What takes `outcome` back, or null when someone has changed it since (or it's gone) */
  function undoFor(outcome: Outcome): (() => void) | null {
    switch (outcome.kind) {
      case "added": {
        const now = itemById(outcome.itemId);
        // Only while it's still waiting: a housemate may have ticked it meanwhile
        if (now?.checked) return null;
        if (items() !== undefined && !now && !waitingAddIds().has(outcome.itemId)) return null;
        return () => {
          forget(outcome.name);
          run(shoppingChanges.remove, { listId, itemId: outcome.itemId });
        };
      }
      case "unticked": {
        const now = itemById(outcome.item.id);
        if (!now || now.checked) return null;
        return () => {
          if (outcome.amount !== null && now.quantity === outcome.amount) {
            run(shoppingChanges.edit, {
              listId,
              itemId: now.id,
              changes: { quantity: outcome.item.quantity },
            });
          }
          forget(outcome.item.name);
          tickBack(now, outcome.item.checkedBy);
        };
      }
      case "amount-set": {
        const now = itemById(outcome.item.id);
        if (!now || now.quantity !== outcome.amount) return null;
        return () =>
          run(shoppingChanges.edit, {
            listId,
            itemId: now.id,
            changes: { quantity: outcome.item.quantity },
          });
      }
      case "already-there":
      case "clash":
      case "taken-off":
      case "ticked-again":
        return null;
    }
  }

  /** Ticks `item` again for whoever had ticked it, or the viewer when nobody's known */
  function tickBack(item: ShoppingItem, checkedBy: PersonSummary | null) {
    run(shoppingChanges.toggle, {
      listId,
      itemId: item.id,
      checked: true,
      by: summaryOf(checkedBy ?? by),
    });
  }

  /**
   * The outcomes undo would still take back, one per item (the latest), so adding something,
   * taking it back and adding it again counts once
   */
  function undoable(outcomes: readonly Outcome[]): Outcome[] {
    const latest = new Map<string, Outcome>();
    for (const outcome of outcomes) {
      const id = outcomeItemId(outcome);
      if (id !== null) latest.set(id, outcome);
    }
    return [...latest.values()].filter((outcome) => undoFor(outcome) !== null);
  }

  function undo(outcomes: readonly Outcome[]): number {
    const actions = undoable(outcomes).flatMap((outcome) => undoFor(outcome) ?? []);
    for (const action of actions) action();
    return actions.length;
  }

  function takeBack(name: string): Outcome | null {
    const found = remembered(itemKey(name));
    if (!found) return null;
    forget(name);
    if (found.kind === "added") {
      run(shoppingChanges.remove, { listId, itemId: found.id });
      return { kind: "taken-off", itemId: found.id, name };
    }
    tickBack(found.item, found.checkedBy);
    return { kind: "ticked-again", item: found.item };
  }

  return {
    put,

    putAll: (entries) => {
      const outcomes = entries.map((entry) =>
        put(
          { name: entry.name, quantity: null },
          { onClash: "settle", usualQuantity: entry.quantity },
        ),
      );
      const changed = outcomes.filter(
        (outcome) => outcome.kind === "added" || outcome.kind === "unticked",
      );
      return { count: changed.length, outcomes: changed, undo: () => undo(changed) };
    },

    settle: (clash, choice) => {
      openClash(null);
      // The item as it is now: a housemate may have changed it while the card was up
      const item = itemById(clash.item.id) ?? clash.item;
      switch (choice) {
        case "untick":
          return item.checked ? untick(item, null) : { kind: "already-there", item };
        case "set-amount": {
          const amount = nextAmount(item, clash.entry);
          return amount === null ? { kind: "already-there", item } : setAmount(item, amount);
        }
        case "add-another":
          return add(clash.entry.name, clash.entry.quantity);
        default:
          return choice satisfies never;
      }
    },

    clash: () => {
      const open = store.read(listId).clash;
      const list = items();
      if (!open || !list) return open;
      const item = list.find((candidate) => candidate.id === open.item.id);
      return item ? { ...open, item, nextAmount: nextAmount(item, open.entry) } : null;
    },

    dismissClash: () => openClash(null),

    takeBack,

    tap: (name, usualQuantity, onClash = "settle") =>
      recorded(
        takeBack(name) ?? putting({ name, quantity: null }, { onClash, usualQuantity }),
        onClash,
      ),

    status: (name) => remembered(itemKey(name))?.kind ?? null,

    addedIds: () => {
      const ids = new Set<string>();
      for (const key of store.read(listId).added.keys()) {
        const found = remembered(key);
        if (found?.kind === "added") ids.add(found.id);
      }
      return ids;
    },

    undoable,

    undo,

    hold: () => store.hold(listId),
  };
}

/**
 * "Added 3 to Groceries · Undo" for what was put on the list, counting only what Undo would still
 * take back. Says so afterwards when someone had changed some of them meanwhile.
 */
export function offerUndoAll(
  entry: Pick<ListEntry, "undoable" | "undo">,
  outcomes: readonly Outcome[],
  listName: string,
): void {
  const still = entry.undoable(outcomes);
  if (still.length === 0) return;
  offerUndo(`Added ${still.length} to ${listName}`, () => {
    const taken = entry.undo(still);
    if (taken < still.length) {
      inform(
        `Took ${taken} of ${still.length} back off ${listName}`,
        "Someone changed the others since.",
      );
    }
  });
}

/** The item an outcome changed, if it changed one */
function outcomeItemId(outcome: Outcome): string | null {
  switch (outcome.kind) {
    case "added":
      return outcome.itemId;
    case "unticked":
    case "amount-set":
      return outcome.item.id;
    case "already-there":
    case "clash":
    case "taken-off":
    case "ticked-again":
      return null;
  }
}

/** A visit to `listId`, for a component to follow (see useListVisit) */
export type ListVisit = {
  /** Keeps the visit's memory while held, as ListEntry's `hold` does. Returns the release. */
  hold: () => () => void;
  /** Calls `onChange` when any visit's memory on this query client changes */
  subscribe: (onChange: () => void) => () => void;
  /** The visit's memory as it is now; a new object each time it changes */
  snapshot: () => ListMemory;
};

export function listVisit(queryClient: QueryClient, listId: string): ListVisit {
  const store = storeFor(queryClient);
  return {
    hold: () => store.hold(listId),
    subscribe: (onChange) => store.subscribe(onChange),
    snapshot: () => store.read(listId),
  };
}

/** What one visit to a list remembers: what it added and unticked, by item key, and the open clash */
type ListMemory = {
  readonly added: ReadonlyMap<string, string>;
  readonly unticked: ReadonlyMap<string, { id: string; checkedBy: PersonSummary | null }>;
  readonly clash: Clash | null;
};

const EMPTY: ListMemory = { added: new Map(), unticked: new Map(), clash: null };

type Store = {
  read: (listId: string) => ListMemory;
  write: (listId: string, change: (memory: ListMemory) => ListMemory) => void;
  hold: (listId: string) => () => void;
  subscribe: (onChange: () => void) => () => void;
};

/** One store per query client, so each test (and each app) starts with nothing remembered */
const stores = new WeakMap<QueryClient, Store>();

function storeFor(queryClient: QueryClient): Store {
  const existing = stores.get(queryClient);
  if (existing) return existing;

  const memories = new Map<string, ListMemory>();
  const holders = new Map<string, number>();
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };

  const store: Store = {
    read: (listId) => memories.get(listId) ?? EMPTY,
    write: (listId, change) => {
      const before = memories.get(listId) ?? EMPTY;
      const after = change(before);
      if (after === before) return;
      memories.set(listId, after);
      notify();
    },
    hold: (listId) => {
      holders.set(listId, (holders.get(listId) ?? 0) + 1);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const left = (holders.get(listId) ?? 1) - 1;
        if (left > 0) {
          holders.set(listId, left);
          return;
        }
        holders.delete(listId);
        if (memories.delete(listId)) notify();
      };
    },
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
  };
  stores.set(queryClient, store);
  return store;
}
