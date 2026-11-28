// Hiding past buys in the Buy again sheet's Edit mode: the row says "Hidden · Undo" for a few
// seconds, folds away, and only then is the past buy forgotten on the server, so Undo never has to
// bring anything back. Part of one opening of the sheet (buy-again-sheet.ts), which says and
// focuses what these rows need.
import type { QueryClient } from "@tanstack/react-query";

import { runChange } from "@/lib/offline-changes.ts";

import type { BuyAgainCatalogItem } from "./buy-again.ts";
import { itemKey } from "./item-entry.ts";
import { shoppingChanges } from "./shopping.changes.ts";

/** How long a hidden row's "Hidden · Undo" stays before the past buy is forgotten */
export const HIDE_UNDO_MS = 5_000;
/** How long a hidden row takes to fold away; matches the row's grid-rows transition */
export const FOLD_MS = 200;

/** The rows in each stage, by item key */
export type HiddenRows = {
  /** Showing "Hidden · Undo" */
  readonly hidden: Readonly<Record<string, true>>;
  /** Folding away, about to be forgotten */
  readonly folding: Readonly<Record<string, true>>;
};

/** What happened to a row, reported before the rows change so focus can leave it first */
export type HideEvent =
  | { kind: "hidden"; key: string; name: string }
  | { kind: "back"; key: string; name: string }
  | { kind: "folding"; key: string };

export type PastBuyHides = {
  hide: (pastBuy: BuyAgainCatalogItem) => void;
  /** Undo: the row comes back and nothing is forgotten */
  undo: (key: string) => void;
  /** Forgets every hidden row now, folding or not */
  commitAll: () => void;
};

type Timeout = ReturnType<typeof setTimeout>;

/** Hidden rows for one opening of the sheet. `onChange` hears every change to the rows. */
export function pastBuyHides(
  queryClient: QueryClient,
  onChange: (rows: HiddenRows, event: HideEvent | null) => void,
): PastBuyHides {
  const hiding = new Map<string, { name: string; variants: string[]; timer: Timeout }>();
  const folding = new Map<string, { variants: string[]; timer: Timeout }>();
  let rows: HiddenRows = { hidden: {}, folding: {} };

  function update(next: Partial<HiddenRows>, event: HideEvent | null = null) {
    rows = { ...rows, ...next };
    onChange(rows, event);
  }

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
    update({ folding: without(rows.folding, key) });
  }

  /** Commit one hide: fold the row away, then forget the past buy once the fold has played */
  function commit(key: string) {
    const held = hiding.get(key);
    if (!held) return;
    clearTimeout(held.timer);
    hiding.delete(key);
    folding.set(key, {
      variants: held.variants,
      timer: setTimeout(() => finishFold(key), FOLD_MS),
    });
    update(
      { hidden: without(rows.hidden, key), folding: { ...rows.folding, [key]: true } },
      { kind: "folding", key },
    );
  }

  return {
    hide: (pastBuy) => {
      const key = itemKey(pastBuy.name);
      clearTimeout(hiding.get(key)?.timer);
      hiding.set(key, {
        name: pastBuy.name,
        variants: pastBuy.variants,
        timer: setTimeout(() => commit(key), HIDE_UNDO_MS),
      });
      update(
        { hidden: { ...rows.hidden, [key]: true } },
        { kind: "hidden", key, name: pastBuy.name },
      );
    },

    undo: (key) => {
      const held = hiding.get(key);
      if (!held) return;
      clearTimeout(held.timer);
      hiding.delete(key);
      update({ hidden: without(rows.hidden, key) }, { kind: "back", key, name: held.name });
    },

    commitAll: () => {
      if (hiding.size > 0) {
        for (const held of hiding.values()) {
          clearTimeout(held.timer);
          forget(held.variants);
        }
        hiding.clear();
        update({ hidden: {} });
      }
      for (const key of folding.keys()) finishFold(key);
    },
  };
}

function without(record: Readonly<Record<string, true>>, key: string) {
  const next = { ...record };
  delete next[key];
  return next;
}
