// Where focus goes when the dock's connection row folds away while it has focus
// (components/layout/HouseholdShell.tsx), so it isn't dropped to the page.

/** Can take focus now: not disabled, and not inside something inert (a folded add field) */
function focusable(element: HTMLElement | null): element is HTMLElement {
  if (!element || element.closest("[inert]")) return false;
  return !(element instanceof HTMLInputElement && element.disabled);
}

/**
 * The add field's input when it can take focus, else the tab for the page you're on, else nothing.
 * The add field folds away (inert) while scrolling, and Household has none.
 */
export function focusAfterRowFolds(dock: HTMLElement): HTMLElement | null {
  const input = dock.querySelector<HTMLElement>("input");
  if (focusable(input)) return input;
  const tab = dock.querySelector<HTMLElement>('a[data-status="active"], a[aria-current="page"]');
  return focusable(tab) ? tab : null;
}
