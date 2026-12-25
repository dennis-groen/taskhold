// The pages `pnpm screenshots` opens, and how their files are named. test/screenshots.test.ts fails
// when a page of the household is missing here, since CI's focus-ring check only opens these.

/** Every page in the demo household; the first list's page is added once the demo has one */
export const DEFAULT_PATHS = [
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

/** "/household/info" as "household-info", and ids as "id", so each file says which page it is */
export const slug = (pagePath: string) =>
  pagePath
    .replaceAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "id")
    .replaceAll(/^\/+|\/+$/g, "")
    .replaceAll(/[^a-zA-Z0-9]+/g, "-") || "home";

/** The paths to open: every page when none are given, with `/lists/:first` as the first list */
export function pagesToOpen(paths: string[], firstList: string | null): string[] {
  if (paths.length === 0) return [...DEFAULT_PATHS, ...(firstList ? [firstList] : [])];
  return paths.map((pagePath) => {
    if (!pagePath.includes(":first")) return pagePath;
    if (!firstList) throw new Error("The demo has no list for /lists/:first");
    return pagePath.replace("/lists/:first", firstList);
  });
}
