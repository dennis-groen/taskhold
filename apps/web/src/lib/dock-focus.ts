function focusable(element: HTMLElement | null): element is HTMLElement {
  if (!element || element.closest("[inert]")) return false;
  const field = element instanceof HTMLInputElement || element instanceof HTMLButtonElement;
  return !(field && element.disabled);
}

export function focusAfterRowFolds(dock: HTMLElement): HTMLElement | null {
  const input = dock.querySelector<HTMLElement>("input");
  return focusable(input) ? input : currentTab(dock);
}

function currentTab(dock: HTMLElement): HTMLElement | null {
  const tab = dock.querySelector<HTMLElement>('a[data-status="active"], a[aria-current="page"]');
  return focusable(tab) ? tab : null;
}

export function focusAcrossFold(
  dock: HTMLElement,
  field: HTMLElement,
  plus: HTMLElement,
  folded: boolean,
): HTMLElement | null {
  const active = dock.ownerDocument.activeElement;
  if (folded) return field.contains(active) ? plus : null;
  if (active !== plus) return null;
  const button = field.querySelector("input") ? null : field.querySelector<HTMLElement>("button");
  return focusable(button) ? button : currentTab(dock);
}
