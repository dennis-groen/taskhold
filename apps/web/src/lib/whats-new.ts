// What's new: short notes about changes people can see, shown once per device after it switches to
// the new version that has them. Glossary: "What's new".
import { readStorage, writeStorage } from "./device-storage.ts";
import { m } from "@/paraglide/messages.js";

/** The newest entry this device has seen, "" if it saw the list while it was empty */
const STORAGE_KEY = "taskhold-whats-new-seen";

export type WhatsNewEntry = {
  /** Never changes once shipped: devices remember the newest one they've seen by it */
  id: string;
  /** When it shipped, as a plain date (YYYY-MM-DD) */
  date: string;
  title: string;
  body: string;
};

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

/** What the one toast after a switch says: the new thing's title, or how many there are */
export function whatsNewToastText(
  unseen: readonly WhatsNewEntry[],
): { message: string; detail?: string } | null {
  const [only, ...more] = unseen;
  if (!only) return null;
  if (more.length === 0) return { message: m.whats_new_toast_one(), detail: only.title };
  return { message: m.whats_new_toast_many({ count: unseen.length }) };
}

/** Every What's new entry, newest first. What gets one: CODING_STANDARDS.md ("What's new") */
export const WHATS_NEW: readonly WhatsNewEntry[] = [
  {
    id: "offline-row-in-dock",
    date: "2026-12-05",
    title: m.whats_new_offline_row_in_dock_title(),
    body: m.whats_new_offline_row_in_dock_body(),
  },
  {
    id: "meals",
    date: "2026-12-03",
    title: m.whats_new_meals_title(),
    body: m.whats_new_meals_body(),
  },
  {
    id: "new-app-icon",
    date: "2026-12-03",
    title: m.whats_new_new_app_icon_title(),
    body: m.whats_new_new_app_icon_body(),
  },
  {
    id: "quiet-new-versions",
    date: "2026-12-03",
    title: m.whats_new_quiet_new_versions_title(),
    body: m.whats_new_quiet_new_versions_body(),
  },
  {
    id: "house-info",
    date: "2026-12-03",
    title: m.whats_new_house_info_title(),
    body: m.whats_new_house_info_body(),
  },
  {
    id: "set-days",
    date: "2026-11-28",
    title: m.whats_new_set_days_title(),
    body: m.whats_new_set_days_body(),
  },
];

/**
 * The entries this device hasn't seen yet, marking them seen: each shows once. Storage that can't
 * be read or written (private browsing) shows nothing rather than the same toast every start.
 */
export function takeWhatsNew(): WhatsNewEntry[] {
  const { unseen, seen } = whatsNewOnStart(readStorage(STORAGE_KEY), WHATS_NEW);
  return writeStorage(STORAGE_KEY, seen) ? unseen : [];
}
