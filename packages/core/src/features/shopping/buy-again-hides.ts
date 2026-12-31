import type { QueryClient } from "@tanstack/react-query";

import { runChange } from "../../lib/offline-changes.ts";

import type { BuyAgainCatalogItem } from "./buy-again.ts";
import { itemKey } from "./item-entry.ts";
import { shoppingChanges } from "./shopping.changes.ts";

export const HIDE_UNDO_MS = 5_000;
export const FOLD_MS = 200;

export type HiddenRows = {
  readonly hidden: Readonly<Record<string, true>>;
  readonly folding: Readonly<Record<string, true>>;
};

export type HideEvent =
  | { kind: "hidden"; key: string; name: string }
  | { kind: "back"; key: string; name: string }
  | { kind: "folding"; key: string };

export type PastBuyHides = {
  hide: (pastBuy: BuyAgainCatalogItem) => void;
  undo: (key: string) => void;
  commitAll: () => void;
};

type Timeout = ReturnType<typeof setTimeout>;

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
    if (variants.length > 0) {
      runChange(queryClient, shoppingChanges.forgetHistory, { names: variants }).catch(() => {});
    }
  }

  function finishFold(key: string) {
    const fold = folding.get(key);
    if (!fold) return;
    clearTimeout(fold.timer);
    folding.delete(key);
    forget(fold.variants);
    update({ folding: without(rows.folding, key) });
  }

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
