export const DEFAULT_PATHS = [
  "/today",
  "/lists",
  "/chores",
  "/meals",
  "/personal",
  "/household",
  "/household/away",
  "/household/info",
  "/household/appearance",
  "/household/notifications",
  "/household/account",
  "/household/whats-new",
  "/invite",
];

export const slug = (pagePath: string) =>
  pagePath
    .replaceAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "id")
    .replaceAll(/^\/+|\/+$/g, "")
    .replaceAll(/[^a-zA-Z0-9]+/g, "-") || "home";

export function pagesToOpen(paths: string[], firstList: string | null): string[] {
  if (paths.length === 0) return [...DEFAULT_PATHS, ...(firstList ? [firstList] : [])];
  return paths.map((pagePath) => {
    if (!pagePath.includes(":first")) return pagePath;
    if (!firstList) throw new Error("The demo has no list for /lists/:first");
    return pagePath.replace("/lists/:first", firstList);
  });
}
