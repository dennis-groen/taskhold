// What the browser's tab, history and a screen reader call each page (HouseholdShell.tsx)

const APP = "taskhold";

const TITLES: Record<string, string> = {
  "/lists": "Shopping",
  "/chores": "Chores",
  "/meals": "Meals",
  "/personal": "To-dos",
  "/household": "Household",
  "/household/info": "House info",
  "/household/away": "Away",
  "/household/appearance": "Appearance",
  "/household/notifications": "Notifications",
  "/household/account": "Account",
  "/household/whats-new": "What's new",
  "/invite": "Invite someone",
};

/** The page first, as a narrow tab cuts off the end: "Groceries · Shopping · taskhold" */
export function pageTitle(pathname: string, lists: { id: string; name: string }[]): string {
  const path = pathname.replace(/\/+$/, "");
  const page = TITLES[path];
  if (page) return `${page} · ${APP}`;
  if (path.startsWith("/lists/")) {
    const list = lists.find(({ id }) => path === `/lists/${id}`);
    return [list?.name, TITLES["/lists"], APP].filter(Boolean).join(" · ");
  }
  return APP;
}
