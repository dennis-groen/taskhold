import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

export function useKeptFocus(
  rootRef: RefObject<HTMLElement | null>,
  fallback: (root: HTMLElement) => HTMLElement | null,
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

  useLayoutEffect(() => {
    const root = rootRef.current;
    const was = last.current;
    const active = document.activeElement;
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
