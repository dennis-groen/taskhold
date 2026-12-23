// Where focus goes when a part of the dock folds away while it has focus
// (components/layout/Dock.tsx), so it isn't dropped to the page.

/** Can take focus now: not disabled, and not inside something inert (a folded add field) */
function focusable(element: HTMLElement | null): element is HTMLElement {
  if (!element || element.closest("[inert]")) return false;
  const field = element instanceof HTMLInputElement || element instanceof HTMLButtonElement;
  return !(field && element.disabled);
}

/**
 * The add field's input when it can take focus, else the tab for the page you're on, else nothing.
 * The add field folds away (inert) while scrolling, and Household has none.
 */
export function focusAfterRowFolds(dock: HTMLElement): HTMLElement | null {
  const input = dock.querySelector<HTMLElement>("input");
  return focusable(input) ? input : currentTab(dock);
}

function currentTab(dock: HTMLElement): HTMLElement | null {
  const tab = dock.querySelector<HTMLElement>('a[data-status="active"], a[aria-current="page"]');
  return focusable(tab) ? tab : null;
}

/**
 * When the add field folds into the + while it has focus, the +; and back to the field when it
 * unfolds. Only to a field that's a button: focus in an input would raise the phone's keyboard
 * just for scrolling, so then it's the tab for the page you're on. Null when focus is elsewhere.
 */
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
