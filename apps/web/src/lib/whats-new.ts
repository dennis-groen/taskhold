// What's new: short notes about changes people can see, shown once per device after it switches to
// the new version that has them (whats-new-seen.ts). Glossary: "What's new". Import WHATS_NEW with
// a dynamic import, except on the What's new page: the notes aren't kept for offline.

export type WhatsNewEntry = {
  /** Never changes once shipped: devices remember the newest one they've seen by it */
  id: string;
  /** When it shipped, as a plain date (YYYY-MM-DD) */
  date: string;
  title: string;
  body: string;
  /** The area it's about, for its icon and colour. Left out for the app as a whole. */
  area?: "shop" | "chores" | "meals" | "todos" | "home";
  /** The page where people can see it, for Show me */
  link?: WhatsNewLink;
};

/** Pages an entry can lead to */
export type WhatsNewLink =
  | "/lists"
  | "/chores"
  | "/meals"
  | "/personal"
  | "/household"
  | "/household/info"
  | "/household/away"
  | "/household/notifications"
  | "/household/appearance"
  | "/household/account"
  | "/invite";

/** Entries by the month they shipped, "2026-12" first, both in the order given (newest first) */
export function byMonth(
  entries: readonly WhatsNewEntry[],
): { month: string; entries: WhatsNewEntry[] }[] {
  const months: { month: string; entries: WhatsNewEntry[] }[] = [];
  for (const entry of entries) {
    const month = entry.date.slice(0, 7);
    const last = months.at(-1);
    if (last?.month === month) last.entries.push(entry);
    else months.push({ month, entries: [entry] });
  }
  return months;
}

/** Every What's new entry, newest first. What gets one: CODING_STANDARDS.md ("What's new") */
export const WHATS_NEW: readonly WhatsNewEntry[] = [
  {
    id: "late-chore-changes",
    date: "2026-12-29",
    area: "chores",
    link: "/chores",
    title: "Chores keep up when you're offline",
    body: "Ticked, skipped or put off a chore without a connection? If someone at home did it in the meantime, theirs now stays as it is. Undo only takes back your own tap, and waits for a connection if there isn't one.",
  },
  {
    id: "shopping-together",
    date: "2026-12-28",
    area: "shop",
    link: "/lists",
    title: "Find each other in the shop",
    body: "Out for the same list? Tap Join on it and split up. While you're both out, the list shows the aisle where the other last ticked something and how long ago, without using your location.",
  },
  {
    id: "repeating-todos",
    date: "2026-12-28",
    area: "todos",
    link: "/personal",
    title: "To-dos that repeat",
    body: "Your private to-dos can repeat like chores do. Both can also fall on a weekday of the month, like every first Monday, or come round every few months. Any to-do that's due can be put off to tomorrow.",
  },
  {
    id: "lost-phone-notifications",
    date: "2026-12-24",
    area: "home",
    link: "/household/account",
    title: "A lost phone goes quiet",
    body: "Sign out of other devices now stops their notifications too, so a lost or old phone no longer shows your chores and to-dos.",
  },
  {
    id: "shorter-list",
    date: "2026-12-23",
    area: "shop",
    link: "/lists",
    title: "A shorter shopping list",
    body: "Aisles now share one card, with a label that stays put as you scroll, and ticked items move to In cart at the bottom. Done shopping is there too.",
  },
  {
    id: "add-from-shopping",
    date: "2026-12-23",
    area: "shop",
    link: "/lists",
    title: "Add from the Shopping page",
    body: "Type an item on the Shopping page and pick which list it goes on. Separate several with commas, or paste a whole note. Each list also shows what's next on it.",
  },
  {
    id: "shop-for-the-week",
    date: "2026-12-23",
    area: "meals",
    link: "/meals",
    title: "Shop for the week's lunches",
    body: "Meals can now put everything this week's lunches need on a shopping list at once. Amounts are added up, and you can leave out what you have at home.",
  },
  {
    id: "chores-at-a-glance",
    date: "2026-12-23",
    area: "chores",
    link: "/chores",
    title: "Chores are easier to scan",
    body: "What's due stands out, and the rest is sorted into This week and Later. Changing a chore now works just like adding one.",
  },
  {
    id: "undo-move-to-chores",
    date: "2026-12-23",
    area: "todos",
    link: "/personal",
    title: "Undo a move to Chores",
    body: "Moved a to-do by mistake? Tap Undo and it's back, notes included. Housemates only see it once the Undo has gone.",
  },
  {
    id: "house-info-at-a-glance",
    date: "2026-12-23",
    area: "home",
    link: "/household/info",
    title: "House info at a glance",
    body: "Codes, the Wi-Fi and phone numbers now fit on smaller cards, with buttons to show, call or share.",
  },
  {
    id: "room-on-a-computer",
    date: "2026-12-23",
    title: "More room on a computer",
    body: "Pages use the width of your screen, and what you open slides in beside the page instead of over it.",
  },
  {
    id: "flat-headers",
    date: "2026-12-21",
    title: "Cleaner colours at the top",
    body: "The top of each page is now one solid colour, without the shine, and the pictures on it line up better.",
  },
  {
    id: "appearance-pictures",
    date: "2026-12-21",
    area: "home",
    link: "/household/appearance",
    title: "See a look before you pick it",
    body: "Appearance, under Household, now shows small pictures of light, dark and auto, and of the round buttons on the left or the right.",
  },
  {
    id: "house-scenes",
    date: "2026-12-21",
    link: "/lists",
    title: "A picture of home on every page",
    body: "The top of each page now shows what's going on there: groceries still to get, a washing line of chores in each person's colour, a plate for every lunch you've planned. On Shopping, a ring shows how far each list has got.",
  },
  {
    id: "plan-the-week",
    date: "2026-12-20",
    area: "meals",
    link: "/meals",
    title: "Plan the week in a few taps",
    body: "An empty week on Meals offers meals you've had: a tap fills the next free day.",
  },
  {
    id: "plain-lists",
    date: "2026-12-19",
    area: "shop",
    link: "/lists",
    title: "Lists that aren't groceries",
    body: "A DIY list, presents or a chemist's run now shows A to Z, without supermarket aisles. Guessed wrong? Switch in the list's ⋯ menu.",
  },
  {
    id: "item-photos",
    date: "2026-12-19",
    area: "shop",
    link: "/lists",
    title: "A photo on a shopping item",
    body: "Not sure which outlet cover or light bulb it was? Tap an item, then Take photo. A camera next to its name opens the photo full screen, in the shop too, even without signal.",
  },
  {
    id: "trip-loop",
    date: "2026-12-18",
    area: "shop",
    link: "/lists",
    title: "Shopping trips without the texts",
    body: "While you're out shopping, anything a housemate adds buzzes your phone, so nobody needs to text you. When you're done, they hear what you got and what's still on the list. Forgot to say you were going? Tick something off and the button at the top offers to let everyone know.",
  },
  {
    id: "time-away",
    date: "2026-12-15",
    area: "chores",
    link: "/household/away",
    title: "Chores wait while you're away",
    body: "Going on holiday? Plan your time away under Household, Away, and tick who's going. Your chores wait until your first day home, so there's nothing to skip, and you get no reminders while you're gone.",
  },
  {
    id: "shopping-aisles",
    date: "2026-12-10",
    area: "shop",
    link: "/lists",
    title: "Your shop's aisles, your way",
    body: 'Something in the wrong aisle? Tap it and change its aisle: it goes there on every list from then on, for everyone. And "Sort aisles" in a list\'s menu puts the aisle cards in the order you walk through that shop.',
  },
  {
    id: "shopping-trip-mode",
    date: "2026-12-10",
    area: "shop",
    link: "/lists",
    title: "Out shopping, your phone keeps up",
    body: "After \"I'm going shopping\", your screen stays on and anything a housemate adds while you're out is marked New, so you don't walk past it. Once everything's ticked, \"Done shopping\" clears the list and ends your trip in one tap.",
  },
  {
    id: "one-line-shopping-rows",
    date: "2026-12-09",
    area: "shop",
    link: "/lists",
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
    area: "meals",
    link: "/meals",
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
    area: "home",
    link: "/household/info",
    title: "House info",
    body: "The Wi-Fi password, door codes and who to call, kept in one place under Household. Lines can stay hidden until you tap their eye.",
  },
  {
    id: "set-days",
    date: "2026-11-28",
    area: "chores",
    link: "/chores",
    title: "Chores can repeat on set days",
    body: "Pick the days a chore comes back on, like every Monday and Thursday, instead of counting from when it was last done.",
  },
];
