import { useEffect, type RefObject } from "react";

import { useSettlingItems } from "@/lib/use-settling-items.ts";

import type { Aisles } from "@taskhold/core/features/shopping/aisles.ts";
import { useListCard } from "@taskhold/core/features/shopping/list-card.hooks.ts";
import type { ShoppingList } from "@taskhold/core/features/shopping/shopping.api.ts";

export function useShoppingCard(list: ShoppingList, aisles: Aisles, viewerId: string) {
  const { listRef, ...rows } = useSettlingItems({ steady: true });
  const card = useListCard(list, { aisles, viewerId, rows });
  useAisleLabelHeight(listRef, card.board.sections.length > 0 && aisles.sorted);
  return { ...card, listRef };
}

function useAisleLabelHeight(listRef: RefObject<HTMLElement | null>, hasList: boolean) {
  useEffect(() => {
    const list = listRef.current;
    if (!hasList || !list) return () => {};
    const root = document.documentElement;
    const short = window.matchMedia("(max-height: 31.25rem)");
    const sync = () => {
      const labels = [...list.querySelectorAll<HTMLElement>("[data-aisle-label]")];
      const tallest = short.matches ? 0 : Math.max(0, ...labels.map((label) => label.offsetHeight));
      root.style.setProperty("--aisle-label-h", `${tallest}px`);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(list);
    short.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      short.removeEventListener("change", sync);
      root.style.removeProperty("--aisle-label-h");
    };
  }, [listRef, hasList]);
}
