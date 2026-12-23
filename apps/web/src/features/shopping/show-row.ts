// Finding an item's row on an open list's page: whether it's in sight, and bringing it there.

/** Each row's pending end of its glow, so a quick second glow isn't cut short */
const glowEnds = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

export function rowOf(itemId: string): HTMLElement | null {
  return document.querySelector(`li[data-item-id="${CSS.escape(itemId)}"]`);
}

/** Whether a box is wholly between two edges: a row half under the header isn't in sight */
export function isWithin(
  box: { top: number; bottom: number },
  edges: { top: number; bottom: number },
): boolean {
  return box.top >= edges.top && box.bottom <= edges.bottom;
}

/** Scrolls a row into view, clear of the header and the dock, and has it glow so the eye finds it */
export function showRow(row: HTMLElement): void {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  row.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  clearTimeout(glowEnds.get(row));
  row.dataset.flash = "";
  glowEnds.set(
    row,
    setTimeout(() => delete row.dataset.flash, 1_200),
  );
}
