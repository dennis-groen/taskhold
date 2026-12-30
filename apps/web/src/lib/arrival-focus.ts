export function focusPageTitle(page: Document): void {
  if (page.activeElement && page.activeElement !== page.body) return;
  const title = page.querySelector<HTMLElement>("main h1");
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}
