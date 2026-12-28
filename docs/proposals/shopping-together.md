# Proposal: shopping together

Status: built on this branch. As built, a few things differ from the text below: once the last-seen lines have scrolled away the list's header shows the most recent one; with others out your own button says "Leave trip"; three or more people make it "Join 3 people"; the bar says who left; the empty list says whose trip is done; clearing partway says it "takes you off the trip"; the list's bar says "3 people out" and the overview names them; screen readers hear who joins and leaves; clearing sends which stay it ends; and a trip holds 50 stays. The rules are kept in [features.md](../features.md). Area: Shopping (`apps/api/src/features/shopping/`, `apps/web/src/features/shopping/`). One new table, one new column on `shopping_trip`, one field added to a response. No new route, and no change to what the app sends.

## The problem

Two people go to a large shop together and split up to be done faster. Finding each other again means calling, or walking the aisles.

The app nearly knows the answer. Every tick says who made it and when, reaches the other phone live, and belongs to an aisle. But a trip has room for one shopper: the second person to tap "I'm going shopping" only hears that someone is already out.

## Goals

- Two or more members can be on the same trip, and each can leave without ending it for the others.
- Someone on a trip can see at a glance which aisle the others were last in, and how long ago.
- Nobody has to do anything extra for it: ticking is enough.

Non-goals:

- **GPS.** It's often tens of metres off indoors, knows nothing about aisles, stops when the screen is off, and needs a permission and much more sensitive data.
- **"Come find me"**, a button that sends your aisle as a push. It can come later.
- **Correcting the time of offline ticks.** The API stamps a tick when it arrives, so one made in a dead spot looks newer than it is once it syncs. Accepted for now.

## The design

### 1. Joining a trip

| Who's looking          | Under the list's header                          |
| ---------------------- | ------------------------------------------------ |
| Nobody is out          | "I'm going shopping", as today                   |
| Sam is out, you're not | **"Join Sam"** ("Join Sam and Noor" for two)     |
| You're out             | The trip bar, with a line for each other shopper |

- Joining needs a connection, like starting. It turns the area's soft tint when you've ticked something in the last 15 minutes, by the same rule that makes the start button ask (`asksToTell`).
- Joining sends no push. People at home see "Sam and Noor are out" in the list's bar, and "3 out" from three people up. The Shopping overview says the same.
- A trip still stops 2 hours after it **started**. Joining doesn't extend it.
- If you both tap "I'm going shopping" at once, the second tap joins.

### 2. Last seen

While you're out, the trip bar has one line for each other person on the trip, most recent tick first:

> **You're out shopping** · End trip
> 3 new since you left
> Sam · Dairy & Eggs · 1 min ago

| Situation                                             | The line says                      |
| ----------------------------------------------------- | ---------------------------------- |
| Their latest tick has an aisle                        | "Sam · Dairy & Eggs · 1 min ago"   |
| The item is under Other, or this is a plain list      | "Sam · picture hooks · 1 min ago"  |
| Under a minute ago                                    | "… · just now"                     |
| Over 5 minutes ago                                    | The same, in the muted text colour |
| No tick since they joined, or their ticks are cleared | "Sam's out too"                    |

- It's worked out on the phone from the list it already has (`last-seen.ts`, pure): the newest item ticked by that person since they joined, put in an aisle by the list's own `Aisles`, so items the household moved count where they were moved to.
- Unticking the latest item falls back to the one before it.
- The age has to move while nobody touches the phone, so the bar re-renders every 30 seconds while it's visible. A tick that seems to be in the future, because the phone's clock is behind, reads "just now".
- The faded colour must still meet the contrast rules in both themes. The age is always in words, so the fade is never the only sign.
- Screen readers can read the line, but it isn't announced as it changes: that would talk over every tick.
- People who aren't on the trip don't see the line. It isn't secret from them, since the list already names who ticked what.

### 3. Leaving, and finishing

| What you do                                    | You       | The others                 |
| ---------------------------------------------- | --------- | -------------------------- |
| "End trip"                                     | Leave     | Stay out                   |
| "Clear ticked", with things still to get       | Leave     | Stay out                   |
| "Done shopping", everything ticked             | Trip ends | **Trip ends for everyone** |
| The last person leaves, or 2 hours have passed | Trip ends | Trip ends                  |

- The **API** decides whether everything is ticked. If someone at home adds milk just as you tap Done shopping, you leave and the others stay out, because there is something left to get.
- Clearing partway also removes the others' ticked items, so they show as "out too" until their next tick.
- With others out, the hint under the button reads "Clears them for everyone and ends the trip for all of you" when everything is ticked, and "Clears them for everyone. Sam stays out" when it isn't.
- Clearing by someone who isn't on the trip ends nothing, as today.

### 4. Pushes

- **Start:** unchanged, sent once by whoever starts.
- **New on Groceries:** goes to each person on the trip, about items others added since that person joined. If Sam adds something while you're both out, you hear about it and Sam doesn't.
- **Done:** sent once, when the trip ends because its last person left or because of Done shopping: "Sam and Noor are done shopping · Still on Groceries: oat milk. Got 11 things." It goes to everyone except the person whose tap ended the trip, so the other shopper also learns why the list emptied. As today, only a trip that notified at its start sends it, and one that times out doesn't.
- **"Got"** counts what anyone on the trip ticked since they joined, including items cleared partway through.

## The API

### Data

New table `shopping_trip_stay`, one row per person per time on a trip:

| Column       | Notes                                                                            |
| ------------ | -------------------------------------------------------------------------------- |
| `id`         | Chosen by the app: the id it already sends to start a trip                       |
| `trip_id`    | Deleted with the trip                                                            |
| `user_id`    | Deleted with the user                                                            |
| `joined_at`  |                                                                                  |
| `left_at`    | Null while they're out. Unique on (`trip_id`, `user_id`) where this is null      |
| `told_until` | Replaces `shopping_trip.told_shopper_until`, which has to be kept per person now |

- `shopping_trip.cleared_item_ids` (`text[]`, default empty) holds the items cleared during the trip that count towards "Got". Ids, not a number, so an Undo that puts items back doesn't count them twice.
- `shopping_trip.shopper_id` stays as who started it. `told_shopper_until` is no longer read, and a later migration drops it.
- **No backfill.** A trip that's running during the deploy has no stays, so it stops showing and its shopper taps the button again. The most this can affect is two hours of trips.
- A trip is running when it hasn't ended, is under 2 hours old, and has someone on it who is still in the household. Starting closes any other trip left open on that list, so the one-per-list index can't block a new one.

### Routes

- **`POST /lists/:listId/trip`** starts a trip, or joins the running one. The body is still `{ id }`, now the id of the stay. A retry with the same id gives back the trip as it is and never joins again after you've left.
- **`DELETE /lists/:listId/trip`** takes the caller off the trip and ends it if they were the last. **From someone who isn't on the trip it now does nothing.** Today it ends the trip whoever asks. No screen offers that, and with two shoppers a repeated request would end the trip for the other person.
- **Clearing ticked items** follows the table in part 3.

### Response

```ts
trip: {
  id, startedAt,
  shopper: { id, name } | null,             // for older apps, see below
  shoppers: { id, name, joinedAt }[],       // new: who's out now, first to join first
} | null
```

## Older apps

An installed app from before this knows one `shopper`, and treats the trip as its own when that's the viewer. So the API fills `shopper` **for whoever is asking**: the viewer if they're on the trip, otherwise the first person still out.

| An older app…                              | What happens                                                                  |
| ------------------------------------------ | ----------------------------------------------------------------------------- |
| whose viewer is on the trip                | Shows "You're out shopping", New marks and End trip, all correct              |
| whose viewer is at home                    | Shows "Sam's out", which is true though not complete. There's no Join button  |
| sends End trip                             | Ends only its own part. It shows no trip until the refetch, then "Noor's out" |
| sends Clear ticked, also one saved offline | The API applies part 3 as the request arrives                                 |
| taps "I'm going shopping" on an old screen | Joins, and shows its own trip bar                                             |

The other way round, a list saved on the phone by an older app has no `shoppers`. The new app then reads `shopper` and `startedAt` as the one person out.

`clearChecked` keeps its variables (`listId`, `shopperId`), so `VERSION` in `offline-cache.ts` isn't bumped. Only what it shows straight away changes: the trip goes when everything is ticked, otherwise just the viewer comes off it.

## The web app

- **`shopping-trip.ts`:** `tripOf` also gives `others`. `start` doubles as join, and its "already out shopping" notice goes. `newSinceTrip` counts from when the viewer joined.
- **`last-seen.ts`** (new): who, where and how long ago, and whether it's faded.
- **`list-board.ts`:** `clearFinishesTrip` stays; the hint also needs to know who else is out.
- **`ShoppingTripBar.tsx`:** the Join button, the last-seen lines, and names in `HousemateOut`.
- **`list-preview.ts`:** names on the overview.
- **Demo:** Noor is already out in the demo household, so a visitor can tap "Join Noor", have a housemate tick something, and watch her aisle change. The seed gets a stay for her, and `demo.service.ts` looks for the housemate in `shoppers`.
- **What's new** gets a note, since people can see this change.

## Privacy

No new kind of data about where someone is: no permission, no coordinates, and last seen is never stored. The API does newly keep who was on a trip and when they joined and left, next to the start and end it keeps today. Leaving the household takes you off its running trip.

## How it's tested

- **`shopping-trips.test.ts`:**
  - joining; both starting at once; a retried id, also after leaving;
  - leaving keeps the others out, and the last to leave ends it;
  - ending twice leaves the other person's trip alone;
  - Done shopping ends it for all, and an item added just before keeps the others out;
  - someone who leaves the household drops off, and a trip with nobody on it doesn't block the next;
  - a list in another household is a 404.
- **`trip-news.test.ts`:** New on Groceries for each shopper without their own adds; one done push, with both names; "Got" across a partial clear and its Undo.
- **Older apps:** `shopper` is the viewer for each of two shoppers, and the first still out for someone at home; the older app's End trip leaves the other out.
- **`last-seen.test.ts`:** each row of the table in part 2, a moved item, an untick, a tick from before joining, and a clock that's behind.
- **`shopping.changes.test.ts`:** clearing with and without things left, and on a list saved without `shoppers`.
- **Screens:** a `shopping-together` scene in light and dark, with the focus-ring and tap-target checks.

## Build order

1. API: table and migration, trip rules, response, pushes, demo seed, then `pnpm contract:update`.
2. Web: joining, leaving and names, then last seen.
3. Scene, screenshots, [features.md](../features.md) and the What's new note.

It ships as one change. The API half alone is safe with every app already installed.
