import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { useSettlingItems } from "@/lib/use-settling-items.ts";

import type { Aisles } from "./aisles.ts";
import { listBoard } from "./list-board.ts";
import { cartAnnouncement, housemateHolds } from "./list-cart.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";

const NO_HOLDS: ReadonlyMap<string, string> = new Map();

/** How long after the cart changes screen readers hear it (see useAnnouncement) */
const ANNOUNCE_AFTER = 150;

/**
 * A list as one card of aisles with In cart below it (listBoard), and the timing around it. Ticks
 * stay where they are for a moment, so a wrong one can be taken back in place, then fold away into
 * the cart together. A housemate's tick is held the same way, so rows don't move under your thumb,
 * and an untick made in the cart stays there until it settles. Screen readers hear where things
 * went.
 *
 * One list per mount: the page is keyed on the list, so nothing carries over from another.
 */
export function useShoppingCard(list: ShoppingList, aisles: Aisles, viewerId: string) {
  const { items } = list;
  const { settling, quiet, touched, holdForOthers, listRef } = useSettlingItems({ steady: true });
  // Unticks made in the cart, with when they'd been ticked, so they keep their place there
  const [heldInCart, setHeldInCart] = useState<ReadonlyMap<string, string>>(NO_HOLDS);
  if (quiet && heldInCart.size > 0) setHeldInCart(NO_HOLDS);
  const others = useHousemateTicksHeld(items, viewerId, !quiet, holdForOthers);
  const held = others.size === 0 ? settling : new Set([...settling, ...others]);
  const board = listBoard(list, { aisles, settling: held, heldInCart, viewerId });
  // The aisles card is on the page only while something's on it, and afresh when the list switches
  // between aisles and A to Z
  useAisleLabelHeight(listRef, board.sections.length > 0 && aisles.sorted);
  const announcement = useAnnouncement(items, board.cart, viewerId);
  return {
    board,
    settling: held,
    listRef,
    announcement,
    /** A tick or untick here: held in place, and an untick made in the cart stays there meanwhile */
    tapped: (item: ShoppingItem, checked: boolean) => {
      if (!checked && item.checkedAt && board.cart.includes(item)) {
        const tickedAt = item.checkedAt;
        setHeldInCart((before) => new Map(before).set(item.id, tickedAt));
      }
      touched(item.id);
    },
  };
}

/**
 * Holds each tick a housemate makes, as if it were a tap here. Which ones is worked out while
 * rendering (`housemateHolds`), so the row is never in the cart for a moment, not even for the
 * announcement; the hold's timer is started once the page has updated. They're let go when the
 * wait they joined is over.
 */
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

/**
 * The last thing said about the cart, worked out when what's in it changes. It's said a moment
 * after the change, once useKeptFocus has moved focus: VoiceOver can drop a polite message that
 * lands in the same frame as a focus move.
 */
function useAnnouncement(items: ShoppingItem[], cart: ShoppingItem[], viewerId: string): string {
  const ids = cart.map((item) => item.id);
  const [state, setState] = useState({ ids, pending: "" });
  // Each saying flips a zero-width space at its end, so the same words twice in a row ("3 moved
  // to In cart") are still a change, and said twice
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

/**
 * The tallest aisle label's height, as `--aisle-label-h` on <html>, so the page's scroll-padding
 * keeps focus clear of a pinned label even when large text wraps it onto two lines. Nothing on a
 * short viewport, where labels don't stick (AisleGroup.tsx). Starts again whenever the aisles card
 * comes back (an emptied list filled again).
 */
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
