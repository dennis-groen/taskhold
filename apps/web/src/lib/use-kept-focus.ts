import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Keeps keyboard and screen-reader focus on the list when the row holding it goes away (it folded into the cart, came back out of it, or a
 * housemate removed it), instead of letting it drop to <body>.
 *
 * Rows are `li[data-item-id]` inside a `[data-focus-zone]` (the aisles card, the cart). When the
 * focused row goes, focus moves to the next row's tick in the same zone, else the one before, else
 * the same item wherever it is now, else `fallback` (In cart's button, say). It runs after React
 * has changed the page and before the browser paints, so nothing is announced in between.
 */
export function useKeptFocus(
  rootRef: RefObject<HTMLElement | null>,
  fallback: (root: HTMLElement) => HTMLElement | null,
  /** Whether the root is on the page now, so listening starts again when it comes back */
  present = true,
) {
  const last = useRef<{ id: string; others: string[]; element: Element } | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!present || !root) return () => {};
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const row = target?.closest("li[data-item-id]");
      const zone = row?.closest("[data-focus-zone]");
      if (!target || !(row instanceof HTMLElement) || !zone) {
        last.current = null;
        return;
      }
      const ids = [...zone.querySelectorAll<HTMLElement>("li[data-item-id]")].map(
        (each) => each.dataset.itemId ?? "",
      );
      const at = ids.indexOf(row.dataset.itemId ?? "");
      last.current = {
        id: row.dataset.itemId ?? "",
        element: target,
        others: [...ids.slice(at + 1), ...ids.slice(0, at).toReversed()],
      };
    };
    root.addEventListener("focusin", onFocusIn);
    return () => root.removeEventListener("focusin", onFocusIn);
  }, [rootRef, present]);

  // After every render: did the row with focus just go?
  useLayoutEffect(() => {
    const root = rootRef.current;
    const was = last.current;
    const active = document.activeElement;
    // Only when the focused control itself left the page: a tap on empty space also leaves focus
    // on <body>, and that's the person's choice
    if (!root || !was || was.element.isConnected || (active && active !== document.body)) return;
    last.current = null;
    const tickOf = (id: string) =>
      root.querySelector<HTMLElement>(
        `li[data-item-id="${CSS.escape(id)}"] :is([role="checkbox"], input[type="checkbox"]):not([inert] *)`,
      );
    const target = [...was.others, was.id].map(tickOf).find(Boolean) ?? fallback(root);
    target?.focus();
  });
}
