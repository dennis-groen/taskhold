# Proposal: the trip loop

Status: built on this branch. Area: Shopping (`apps/api/src/features/shopping/`, `apps/web/src/features/shopping/`). One new column on `shopping_trip`, one new API scheduler, no route or response change, no `defineChange` change.

## The problem

taskhold's goal is to spend as little time in it as possible. Around a shopping trip, people still fall back on WhatsApp, which means the app isn't doing its job:

1. **"Added oat milk!!"** Housemates see "Sam is going shopping · Need anything? Add it to Groceries." They add it. The shopper's phone marks it **New**, but only if the list is open on screen. Phones are in pockets between aisles, so the housemate texts as well, to be sure.
2. **"Did you get the eggs?"** When the trip ends, nobody at home hears about it. The "is going shopping" notification stays on their lock screen, now out of date, and the only way to find out what came home is to open the list or ask.
3. **Forgetting to press the button.** Everything above starts with "I'm going shopping". People remember once they're in the shop, ticking, and by then it feels too late to bother.

## Goals

- A housemate's add reaches the shopper without a text, and without the shopper having to look.
- When the shopper finishes, the people who were told about the trip learn how it went.
- Starting a trip late is one tap, offered at the moment people realise.
- No new settings, no new concepts, and no extra notifications for people who didn't ask for them.
- Installed apps on an older build get parts 1 and 2 without updating.

Non-goals: typed replies from a notification, notification buttons (iPhone shows none), a "couldn't get it" mark (an item left unticked already says that), and starting a trip by location (a web app can't).

## The design

### 1. New on your list, while you're out (API)

While a trip is running, items that **someone other than the shopper** adds to the list are sent to the shopper's phones as one notification:

> **New on Groceries**
> Oat milk and eggs · from Hannah

- It lists what the shopper's phone would mark New (`newSinceTrip`): still to get, added by someone else after the trip started. Up to three names, then "and 2 more". The names of who added them, one or two, then "your housemates" for more.
- **One notification per trip, updated in place.** It's tagged `shopping-new-<tripId>`, so a second add replaces the first instead of stacking. Tapping it opens the list, where the trip bar's "2 new since you left" takes over.
- **Each telling buzzes.** A replacement is silent by default, so the message carries `renotify: true` (an optional field; older `push-handler.js` copies ignore it). A push about a page the person is looking at shows without a sound (`silent`).
- **It goes away when it's done its job.** The app closes it while the shopper's list is open, and when their trip ends (`closeTripNews`, `getNotifications({ tag })`).
- **Batched by an API scheduler** (`shopping.scheduler.ts`, every 20 seconds), not sent from the add request:
  - Meals' Send to list makes one request per ingredient, so sending from the request would buzz the shopper several times in a row.
  - Only items added more than 15 seconds ago count, so a burst arrives as one push.
  - Each trip keeps `told_shopper_until`: the newest add time already told. The scheduler claims a trip by moving that mark forward with a conditional update, so two API instances never both send.
  - An item added inside the 15 seconds goes out on the next run.
- **Who gets it:** the shopper, on devices with "When someone goes shopping" on. That's the switch that already covers trip notifications. Its line under Reminders becomes "And what's added while you're out". The shopper must still be a member of the household: someone who left mid-trip never gets its items.
- Nothing is sent once the trip has ended, after its two hours, or for the shopper's own adds.

### 2. Back from the shop (API)

When the **shopper** ends their trip, with Done shopping, clearing the ticked items, or End trip, the housemates who were told about it get its outcome. The notification uses the same tag as "is going shopping", so it replaces that one rather than adding a second:

> **Sam is done shopping**
> Still on Groceries: oat milk. Got 11 things.

What's left comes first, so it survives a lock screen cutting the body short.

| Trip ended with              | Body                                                 |
| ---------------------------- | ---------------------------------------------------- |
| Things bought, things left   | Still on Groceries: oat milk and eggs. Got 8 things. |
| Things bought, nothing left  | Got all 8 things on Groceries.                       |
| Nothing ticked, things left  | Still on Groceries: oat milk.                        |
| Nothing ticked, nothing left | Nothing left on Groceries.                           |

- "Got" counts what the shopper ticked since the trip started. A housemate ticking "we have it" at home doesn't count.
- Item names over 28 characters and list names over 24 are cut short with "…".
- **Sent only for a trip that notified at its start** (`shopping_trip.notified`). A quiet restart within 30 minutes told nobody, so its end tells nobody either, and nobody gets an outcome for a trip they never heard about.
- **Sent only when the shopper ends it.** A housemate pressing End trip, or a trip timing out after two hours, sends nothing.
- It goes to the same people as the start (`tellHousemates`): everyone except the shopper who has trip notifications on.

### 3. "Out shopping? Let everyone know" (web)

When nobody's trip is running and the viewer ticks something on a list, the "I'm going shopping" button under the header changes to **"Out shopping? Let everyone know"** in the area's soft tint (the `soft` button variant: a filled one read as a second header slab), with its icon in bold, a 300ms colour fade, and an `sr-only` output so screen readers hear the change. One tap does what the button always did. It's the same button, so there's nothing to dismiss and no toast. DESIGN.md keeps toasts away from confirming a tick.

Screenshots: [light](shopping-trip-loop/shopping-trip-asks-to-tell.light.png) · [dark](shopping-trip-loop/shopping-trip-asks-to-tell.dark.png) (`pnpm screenshots --scene shopping-trip`).

It shows only when all of these hold (`asksToTell` in `shopping-trip.ts`):

- The viewer ticked an item in the last 15 minutes.
- They're online. Starting a trip needs a connection, as it does today.
- They have a housemate. With nobody to tell, there's nothing to offer.
- This device hasn't started or ended a trip, on any list, in the last two hours, so ticking leftovers after End trip doesn't bring the prompt back. That time is kept on the device (`taskhold-last-trip`, through `device-storage.ts`).

## Older apps

- **Parts 1 and 2 are server-only.** The push payload keeps its shape (`title`, `body`, `url`, `tag`), so the `push-handler.js` in installed apps shows them as is.
- **Routes:** no route, request or response changes, and `contract/api.json` doesn't change.
- **Buzzing on replacement:** `renotify` is an optional field. Phones still running the previous service worker ignore it, so their "New on …" replacements stay silent until the app moves to the new version (within a day of use).
- **Part 3** is web only.

## Privacy

Item names appear on the shopper's lock screen and the housemates' lock screens. The daily reminder already shows chore names the same way, and only people who turned trip notifications on get them. The encrypted Web Push payload is unchanged.

## How it's tested

- **`trip-news.ts`:** the wording, unit tested (names in words, the four outcomes).
- **`trip-news.test.ts`, integration tests:**
  - only others' adds;
  - one push per burst, with the 15-second wait;
  - two runs never send the same news twice;
  - a second add replaces the first by tag;
  - nothing after the trip ends, or to a shopper who left;
  - the outcome on clear and on End trip by the shopper;
  - no outcome for a housemate's End trip or for a trip that didn't notify.
- **`shopping-trip.test.ts`:** `asksToTell` and its four conditions.
