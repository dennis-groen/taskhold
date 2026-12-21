// What's new: short notes about changes people can see, shown once per device after it switches to
// the new version that has them. Glossary: "What's new".
import { readStorage, writeStorage } from "./device-storage.ts";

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

/** Every What's new entry, newest first. What gets one: CODING_STANDARDS.md ("What's new") */
export const WHATS_NEW: readonly WhatsNewEntry[] = [
  {
    id: "flat-headers",
    date: "2026-12-21",
    title: "Cleaner colours at the top",
    body: "The top of each page is now one solid colour, without the shine, and the pictures on it line up better.",
  },
  {
    id: "appearance-pictures",
    date: "2026-12-21",
    title: "See a look before you pick it",
    body: "Appearance, under Household, now shows small pictures of light, dark and auto, and of the round buttons on the left or the right.",
  },
  {
    id: "house-scenes",
    date: "2026-12-21",
    title: "A picture of home on every page",
    body: "The top of each page now shows what's going on there: groceries still to get, a washing line of chores in each person's colour, a plate for every lunch you've planned. On Shopping, a ring shows how far each list has got.",
  },
  {
    id: "plan-the-week",
    date: "2026-12-20",
    title: "Plan the week in a few taps",
    body: "An empty week on Meals offers meals you've had: a tap fills the next free day.",
  },
  {
    id: "plain-lists",
    date: "2026-12-19",
    title: "Lists that aren't groceries",
    body: "A DIY list, presents or a chemist's run now shows A to Z, without supermarket aisles. Guessed wrong? Switch in the list's ⋯ menu.",
  },
  {
    id: "item-photos",
    date: "2026-12-19",
    title: "A photo on a shopping item",
    body: "Not sure which outlet cover or light bulb it was? Tap an item, then Take photo. A camera next to its name opens the photo full screen, in the shop too, even without signal.",
  },
  {
    id: "trip-loop",
    date: "2026-12-18",
    title: "Shopping trips without the texts",
    body: "While you're out shopping, anything a housemate adds buzzes your phone, so nobody needs to text you. When you're done, they hear what you got and what's still on the list. Forgot to say you were going? Tick something off and the button at the top offers to let everyone know.",
  },
  {
    id: "time-away",
    date: "2026-12-15",
    title: "Chores wait while you're away",
    body: "Going on holiday? Plan your time away under Household, Away, and tick who's going. Your chores wait until your first day home, so there's nothing to skip, and you get no reminders while you're gone.",
  },
  {
    id: "shopping-aisles",
    date: "2026-12-10",
    title: "Your shop's aisles, your way",
    body: 'Something in the wrong aisle? Tap it and change its aisle: it goes there on every list from then on, for everyone. And "Sort aisles" in a list\'s menu puts the aisle cards in the order you walk through that shop.',
  },
  {
    id: "shopping-trip-mode",
    date: "2026-12-10",
    title: "Out shopping, your phone keeps up",
    body: "After \"I'm going shopping\", your screen stays on and anything a housemate adds while you're out is marked New, so you don't walk past it. Once everything's ticked, \"Done shopping\" clears the list and ends your trip in one tap.",
  },
  {
    id: "one-line-shopping-rows",
    date: "2026-12-09",
    title: "More of your list on screen",
    body: 'Each item on a shopping list now takes one line, so you scroll less in the shop. A small avatar after the name shows who added it instead of "Added by Sam" underneath; tap the item to see when.',
  },
  {
    id: "no-waiting-for-the-server",
    date: "2026-12-08",
    title: "Quicker on a slow connection",
    body: "taskhold now opens with what's already on your phone and switches between tabs straight away, checking with the server in the background instead of waiting for it first. Chores, Meals, To-dos and your lists load ahead, so even the first tap on each opens at once.",
  },
  {
    id: "offline-row-in-dock",
    date: "2026-12-05",
    title: "Offline, without covering anything",
    body: "When you lose your connection, a row above the add field now says so and counts what's waiting, instead of a pill over the top of the page. Ticks still waiting to sync show a small clock, on chores and to-dos too. When you're back online it shows them going out, then gets out of the way.",
  },
  {
    id: "meals",
    date: "2026-12-03",
    title: "Meals",
    body: "Plan the week's lunches together in the new Meals tab: what you're eating, who's cooking, and the ingredients. Send to list puts them on a shopping list, leaving out what's on it already, and meals you've had come back as Cook again.",
  },
  {
    id: "new-app-icon",
    date: "2026-12-03",
    title: "A new app icon",
    body: "The home screen icon is now the same three-colour house you see in the app. On Android, press and hold it to jump straight to Shopping, Chores, To-dos or Household. On iPhone, remove taskhold from your home screen and add it again to get the new icon.",
  },
  {
    id: "quiet-new-versions",
    date: "2026-12-03",
    title: "No more reload prompts",
    body: "taskhold now moves to its newest version by itself while it's in the background. When something new arrives, it's listed here.",
  },
  {
    id: "house-info",
    date: "2026-12-03",
    title: "House info",
    body: "The Wi-Fi password, door codes and who to call, kept in one place under Household. Lines can stay hidden until you tap their eye.",
  },
  {
    id: "set-days",
    date: "2026-11-28",
    title: "Chores can repeat on set days",
    body: "Pick the days a chore comes back on, like every Monday and Thursday, instead of counting from when it was last done.",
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
