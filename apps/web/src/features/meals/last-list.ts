// The shopping list this device last sent a meal's ingredients to, offered first next time. Kept
// on this device only, like the other choices a phone remembers.
const KEY = "taskhold:meals-list";

export function lastListId(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    // Storage blocked (private mode): nothing remembered
    return null;
  }
}

export function rememberList(listId: string): void {
  try {
    localStorage.setItem(KEY, listId);
  } catch {
    // Not kept; the lists show in their usual order next time
  }
}

/** The lists with the one last sent to first, the rest as they were */
export function lastListFirst<List extends { id: string }>(lists: readonly List[]): List[] {
  const last = lastListId();
  return lists.toSorted((a, b) => Number(b.id === last) - Number(a.id === last));
}
