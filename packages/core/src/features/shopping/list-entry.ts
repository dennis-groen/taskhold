import type { QueryClient } from "@tanstack/react-query";

import { inform, offerUndo } from "../../lib/feedback.ts";
import { runChange, waitingVars, type Change } from "../../lib/offline-changes.ts";
import { summaryOf, youOrFirstName, type PersonSummary } from "../../lib/shared-with.ts";
import { platform } from "../../lib/platform.ts";

import { findOnList, itemKey, type Entry } from "./item-entry.ts";
import { stepQuantity } from "./item-quantity.ts";
import type { ShoppingItem } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { listQuery } from "./shopping.queries.ts";

export type Outcome =
  | { kind: "added"; itemId: string; name: string; quantity: string | null }
  | { kind: "unticked"; item: ShoppingItem; amount: string | null }
  | { kind: "amount-set"; item: ShoppingItem; amount: string }
  | { kind: "already-there"; item: ShoppingItem }
  | { kind: "clash"; item: ShoppingItem; entry: Entry; nextAmount: string | null }
  | { kind: "taken-off"; itemId: string; name: string }
  | { kind: "ticked-again"; item: ShoppingItem };

export type Clash = Extract<Outcome, { kind: "clash" }>;

export type ClashChoice = "untick" | "set-amount" | "add-another";

export type PutOptions = {
  onClash: "ask" | "settle";
  usualQuantity?: string | null;
};

export type ListEntry = {
  put: (entry: Entry, options: PutOptions) => Outcome;
  putAll: (entries: readonly { name: string; quantity: string | null }[]) => {
    count: number;
    outcomes: Outcome[];
    undo: () => number;
  };
  settle: (clash: Clash, choice: ClashChoice) => Outcome;
  clash: () => Clash | null;
  dismissClash: () => void;
  takeBack: (name: string) => Outcome | null;
  tap: (name: string, usualQuantity: string | null, onClash?: PutOptions["onClash"]) => Outcome;
  status: (name: string) => "added" | "unticked" | null;
  addedIds: () => ReadonlySet<string>;
  undoable: (outcomes: readonly Outcome[]) => Outcome[];
  undo: (outcomes: readonly Outcome[]) => number;
  hold: () => () => void;
};

export function whoTicked({ checkedBy }: ShoppingItem, viewerId: string): string {
  return checkedBy ? youOrFirstName(checkedBy, viewerId) : "Someone";
}

export function nextAmount(item: ShoppingItem, entry: Entry): string | null {
  if (item.checked) return null;
  if (entry.quantity) return entry.quantity === item.quantity ? null : entry.quantity;
  return stepQuantity(item.quantity ?? "", 1) || null;
}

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
    runChange(queryClient, change, vars).catch(() => {});
  }

  function add(name: string, quantity: string | null): Outcome {
    const id = platform().newId();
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
        .map((mutation) => waitingVars(shoppingChanges.add, mutation).id),
    );
  }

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

  function undoFor(outcome: Outcome): (() => void) | null {
    switch (outcome.kind) {
      case "added": {
        const now = itemById(outcome.itemId);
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

  function tickBack(item: ShoppingItem, checkedBy: PersonSummary | null) {
    run(shoppingChanges.toggle, {
      listId,
      itemId: item.id,
      checked: true,
      by: summaryOf(checkedBy ?? by),
    });
  }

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

export type ListVisit = {
  hold: () => () => void;
  subscribe: (onChange: () => void) => () => void;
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
