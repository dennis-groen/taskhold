export type PageShape =
  | { slab: "overview"; title: string }
  | { slab: "compact"; counts: boolean }
  | { slab: "none" };

const OVERVIEWS: Record<string, string | undefined> = {
  "/today": "Today",
  "/lists": "Shopping",
  "/chores": "Chores",
  "/meals": "Meals",
  "/personal": "To-dos",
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
