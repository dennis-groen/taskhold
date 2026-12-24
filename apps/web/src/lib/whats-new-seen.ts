// Which What's new entries this device has seen. The notes themselves (whats-new.ts) load on their
// own, after the app: they only grow, and nothing needs them to open.
import { readStorage, removeStorage, writeStorage } from "./device-storage.ts";
import type { WhatsNewEntry } from "./whats-new.ts";

/** The newest entry this device has seen, "" if it saw the list while it was empty */
const SEEN_KEY = "taskhold-whats-new-seen";
/** The ids of entries that came since the What's new page was last open, for its New marks */
const UNREAD_KEY = "taskhold-whats-new-unread";

/**
 * What a device shows as the app starts, and what it saves as seen. `saved` is what it saved last
 * time, or null if it never saved anything: a new install, which starts up to date.
 */
export function whatsNewOnStart(
  saved: string | null,
  entries: readonly WhatsNewEntry[],
): { unseen: WhatsNewEntry[]; seen: string } {
  const newest = entries[0]?.id ?? "";
  if (saved === null) return { unseen: [], seen: newest };
  // "" is a device that saw the list while it was empty: everything since is new to it
  const seenAt = saved === "" ? entries.length : entries.findIndex((entry) => entry.id === saved);
  // An id the list doesn't have (an entry taken out) can't say what's newer: start up to date
  return { unseen: seenAt === -1 ? [] : entries.slice(0, seenAt), seen: newest };
}

/**
 * What the one toast after a switch says: the new thing's title, or how many there are. It leads to
 * the What's new page only online: the page is kept once fetched, not as the app installs
 * (offline-files.ts), so offline the toast only says so.
 */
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

/**
 * The entries this device hasn't seen yet, marking them seen: each shows once. Storage that can't
 * be read or written (private browsing) shows nothing rather than the same toast every start.
 * They stay unread until the What's new page is opened.
 */
export function takeWhatsNew(entries: readonly WhatsNewEntry[]): WhatsNewEntry[] {
  const { unseen, seen } = whatsNewOnStart(readStorage(SEEN_KEY), entries);
  if (!writeStorage(SEEN_KEY, seen)) return [];
  if (unseen.length > 0) {
    writeStorage(UNREAD_KEY, [...unseen.map(({ id }) => id), ...unreadWhatsNew()].join(" "));
  }
  return unseen;
}

/** The ids of entries nobody has read on this device yet */
export function unreadWhatsNew(): string[] {
  return readStorage(UNREAD_KEY)?.split(" ") ?? [];
}

/** The page has been opened: nothing is unread any more */
export function markWhatsNewRead(): void {
  removeStorage(UNREAD_KEY);
}
