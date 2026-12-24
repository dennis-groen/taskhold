/** What the top of a page looks like, for the skeleton that stands in for it while it loads */
export type PageShape =
  /** A tab's first page: the tall slab with a scene. The title is known before the page is. */
  | { slab: "overview"; title: string }
  /** A page inside an area: the compact bar, with a line of counts under it on a list */
  | { slab: "compact"; counts: boolean }
  /** No slab */
  | { slab: "none" };

const OVERVIEWS: Record<string, string | undefined> = {
  "/lists": "Shopping",
  "/chores": "Chores",
  "/meals": "Meals",
  "/personal": "To-dos",
  // The household's own name, which only the page has
  "/household": "",
};

export function pageShape(path: string): PageShape {
  const title = OVERVIEWS[path.replace(/(?<=.)\/$/, "")];
  if (title !== undefined) return { slab: "overview", title };
  if (path.startsWith("/lists/")) return { slab: "compact", counts: true };
  if (path === "/invite" || path.startsWith("/household/"))
    return { slab: "compact", counts: false };
  return { slab: "none" };
}
