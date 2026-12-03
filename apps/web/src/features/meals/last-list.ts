// The shopping list this device last sent a meal's ingredients to, offered first next time. Kept
// on this device only, like the other choices a phone remembers.
import { readStorage, writeStorage } from "@/lib/device-storage.ts";

const KEY = "taskhold:meals-list";

export function lastListId(): string | null {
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
