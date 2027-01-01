import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { Aisles } from "./aisles.ts";
import { listBoard } from "./list-board.ts";
import { cartAnnouncement, housemateHolds } from "./list-cart.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";

const NO_HOLDS: ReadonlyMap<string, string> = new Map();

const ANNOUNCE_AFTER = Temporal.Duration.from({ milliseconds: 150 });

export type SettlingRows = {
  settling: ReadonlySet<string>;
  quiet: boolean;
  touched: (itemId: string) => void;
  holdForOthers: (itemIds: readonly string[]) => void;
};

export function useListCard(
  list: ShoppingList,
  {
    aisles,
    viewerId,
    rows: { settling, quiet, touched, holdForOthers },
  }: { aisles: Aisles; viewerId: string; rows: SettlingRows },
) {
  const { items } = list;
  const [heldInCart, setHeldInCart] = useState<ReadonlyMap<string, string>>(NO_HOLDS);
  if (quiet && heldInCart.size > 0) setHeldInCart(NO_HOLDS);
  const others = useHousemateTicksHeld(items, viewerId, !quiet, holdForOthers);
  const held = others.size === 0 ? settling : new Set([...settling, ...others]);
  const board = listBoard(list, { aisles, settling: held, heldInCart, viewerId });
  const announcement = useAnnouncement(items, board.cart, viewerId);
  return {
    board,
    settling: held,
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
      ANNOUNCE_AFTER.total("milliseconds"),
    );
    return () => clearTimeout(later);
  }, [state]);
  return said.text && `${said.text}${said.flip ? "\u200B" : ""}`;
}
