/**
 * After moving to another page, focus goes to its title when what was tapped went away with the old
 * page and the browser dropped focus to the document: a screen reader then says where you are, and
 * Tab carries on from there. Focus still on something (a tab, a field) stays where it is.
 */
export function focusPageTitle(page: Document): void {
  if (page.activeElement && page.activeElement !== page.body) return;
  const title = page.querySelector<HTMLElement>("main h1");
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}
