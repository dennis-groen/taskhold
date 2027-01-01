import { readStorage, removeStorage, writeStorage } from "@taskhold/core/lib/device-storage.ts";
import type { WhatsNewEntry } from "./whats-new.ts";

const SEEN_KEY = "taskhold-whats-new-seen";
const UNREAD_KEY = "taskhold-whats-new-unread";

export function whatsNewOnStart(
  saved: string | null,
  entries: readonly WhatsNewEntry[],
): { unseen: WhatsNewEntry[]; seen: string } {
  const newest = entries[0]?.id ?? "";
  if (saved === null) return { unseen: [], seen: newest };
  const seenAt = saved === "" ? entries.length : entries.findIndex((entry) => entry.id === saved);
  return { unseen: seenAt === -1 ? [] : entries.slice(0, seenAt), seen: newest };
}

export function whatsNewToastText(
  unseen: readonly WhatsNewEntry[],
  online: boolean,
): { message: string; detail?: string; opensPage: boolean } | null {
  const [only, ...more] = unseen;
  if (!only) return null;
  if (more.length === 0)
    return { message: "New in taskhold", detail: only.title, opensPage: online };
  return { message: `${unseen.length} new things in taskhold`, opensPage: online };
}

export function takeWhatsNew(entries: readonly WhatsNewEntry[]): WhatsNewEntry[] {
  const { unseen, seen } = whatsNewOnStart(readStorage(SEEN_KEY), entries);
  if (!writeStorage(SEEN_KEY, seen)) return [];
  if (unseen.length > 0) {
    writeStorage(UNREAD_KEY, [...unseen.map(({ id }) => id), ...unreadWhatsNew()].join(" "));
  }
  return unseen;
}

export function unreadWhatsNew(): string[] {
  return readStorage(UNREAD_KEY)?.split(" ") ?? [];
}

export function openWhatsNew(entries: readonly WhatsNewEntry[]): string[] {
  takeWhatsNew(entries);
  return unreadWhatsNew();
}

export function markWhatsNewRead(): void {
  removeStorage(UNREAD_KEY);
}
