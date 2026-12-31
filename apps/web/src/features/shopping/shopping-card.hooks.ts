import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { useSettlingItems } from "@/lib/use-settling-items.ts";

import type { Aisles } from "@taskhold/core/features/shopping/aisles.ts";
import { listBoard } from "@taskhold/core/features/shopping/list-board.ts";
import { cartAnnouncement, housemateHolds } from "@taskhold/core/features/shopping/list-cart.ts";
import type { ShoppingItem, ShoppingList } from "@taskhold/core/features/shopping/shopping.api.ts";

const NO_HOLDS: ReadonlyMap<string, string> = new Map();

const ANNOUNCE_AFTER = 150;

export function useShoppingCard(list: ShoppingList, aisles: Aisles, viewerId: string) {
  const { items } = list;
  const { settling, quiet, touched, holdForOthers, listRef } = useSettlingItems({ steady: true });
  const [heldInCart, setHeldInCart] = useState<ReadonlyMap<string, string>>(NO_HOLDS);
  if (quiet && heldInCart.size > 0) setHeldInCart(NO_HOLDS);
  const others = useHousemateTicksHeld(items, viewerId, !quiet, holdForOthers);
  const held = others.size === 0 ? settling : new Set([...settling, ...others]);
  const board = listBoard(list, { aisles, settling: held, heldInCart, viewerId });
  useAisleLabelHeight(listRef, board.sections.length > 0 && aisles.sorted);
  const announcement = useAnnouncement(items, board.cart, viewerId);
  return {
    board,
    settling: held,
    listRef,
    announcement,
    tapped: (item: ShoppingItem, checked: boolean) => {
      if (!checked && item.checkedAt && board.cart.includes(item)) {
        const tickedAt = item.checkedAt;
        setHeldInCart((before) => new Map(before).set(item.id, tickedAt));
      }
      touched(item.id);
    },
  };
}

function useHousemateTicksHeld(
  items: ShoppingItem[],
  viewerId: string,
  waiting: boolean,
  hold: (itemIds: readonly string[]) => void,
): ReadonlySet<string> {
  const [state, setState] = useState(() => housemateHolds(null, items, viewerId, false));
  const next = housemateHolds(state, items, viewerId, waiting);
  if (next !== state) setState(next);
  const held = next.held;
  const handedOver = useRef<ReadonlySet<string>>(held);
  useLayoutEffect(() => {
    hold([...held].filter((id) => !handedOver.current.has(id)));
    handedOver.current = held;
  }, [held, hold]);
  return held;
}

function useAnnouncement(items: ShoppingItem[], cart: ShoppingItem[], viewerId: string): string {
  const ids = cart.map((item) => item.id);
  const [state, setState] = useState({ ids, pending: "" });
  const [said, setSaid] = useState({ text: "", flip: false });
  if (ids.join() !== state.ids.join())
    setState({ ids, pending: cartAnnouncement(state.ids, cart, items, viewerId) });
  useEffect(() => {
    if (!state.pending) return () => {};
    const later = setTimeout(
      () => setSaid((last) => ({ text: state.pending, flip: !last.flip })),
      ANNOUNCE_AFTER,
    );
    return () => clearTimeout(later);
  }, [state]);
  return said.text && `${said.text}${said.flip ? "\u200B" : ""}`;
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
