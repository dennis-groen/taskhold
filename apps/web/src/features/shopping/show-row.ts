const glowEnds = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

export function rowOf(itemId: string): HTMLElement | null {
  return document.querySelector(`li[data-item-id="${CSS.escape(itemId)}"]`);
}

export function isWithin(
  box: { top: number; bottom: number },
  edges: { top: number; bottom: number },
): boolean {
  return box.top >= edges.top && box.bottom <= edges.bottom;
}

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
