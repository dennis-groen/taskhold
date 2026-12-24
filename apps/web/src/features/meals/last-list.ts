// The shopping list this device last sent a meal's ingredients to, offered first next time. Kept
// on this device only, like the other choices a phone remembers.
import { readStorage, writeStorage } from "@/lib/device-storage.ts";

const KEY = "taskhold:meals-list";

function lastListId(): string | null {
  return readStorage(KEY);
}

export function rememberList(listId: string): void {
  writeStorage(KEY, listId);
}

/** The lists with the one last sent to first, the rest as they were */
export function lastListFirst<List extends { id: string }>(lists: readonly List[]): List[] {
  const last = lastListId();
  return lists.toSorted((a, b) => Number(b.id === last) - Number(a.id === last));
}

/**
 * The list a tap sends to without asking: the only one, or the one this device last sent to while
 * it's still there. Null when it has to be picked.
 */
export function sendTarget<List extends { id: string }>(
  lists: readonly List[],
  last: string | null = lastListId(),
): List | null {
  const [only, ...others] = lists;
  if (only && others.length === 0) return only;
  return lists.find((list) => list.id === last) ?? null;
}
