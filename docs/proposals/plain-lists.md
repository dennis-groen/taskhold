# Proposal: plain lists, for shopping that isn't groceries

Status: built on this branch. Area: Shopping (`apps/api/src/features/shopping/`, `apps/web/src/features/shopping/`). One new nullable column on `shopping_list`, one new route, one new field on a list, two new offline changes.

## The problem

Lists aren't only for groceries: a DIY list, a pharmacy run, presents, things for the kids' school. Today the shopping area treats every list as a supermarket trip:

- Items are sorted into supermarket aisles (Produce through Personal care, plus Other) by an English word list (`grocery-words.ts`, `categories.ts`).
- A list where nothing is recognised already shows one card without headings. The awkward case is a list where a few things are recognised. A DIY list with "outlet cover, light bulb, battery, wall plugs" shows a Household card with the bulb and the batteries, and an Other card with the rest. The demo's own Hardware store list looks like that.
- Around the list, everything talks supermarket: the add field's hint ('Add to Hardware store, e.g. "2 milk"'), the dock's preview ("Adds Screws to Other"), "Sort aisles to match your shop", the Aisle field in the edit sheet, and Buy again's aisle cards.

![Before: the DIY list](plain-lists/before-diy.light.png) ![Before: a mixed list](plain-lists/before-mixed.light.png)

taskhold's goal is to spend as little time in it as possible. So the fix should need no setup and offer no new choice when making a list.

## Goals

- A list that isn't for the supermarket shows as one card, A to Z, with no aisle names anywhere around it.
- Groceries look exactly as they do today.
- Nobody has to say what a list is for. The app works it out from the items.
- When it works it out wrong, one tap in the list's ⋯ menu fixes it, for everyone in the household.
- A list doesn't change shape while someone is shopping from it.

Non-goals: aisles for other kinds of shop (a DIY store's own sections, a chemist's), choosing a type when making a list, and word lists in other languages. Those are possible follow-ups; the last two are noted under "Later".

## The design

Why the guess lives on the phone rather than the server: [ADR 0009](../adr/0009-plain-lists-are-guessed-on-the-phone.md).

### Words

A **plain list** is a shopping list shown as one card, A to Z, without aisles. **Aisle** is the user's word for a supermarket section an item goes in (Produce, Bakery, … Other). Both go in GLOSSARY.md.

### The guess

A list sorts into aisles when **someone sorted its aisles for their shop, or at least 2 of its items are food, and there are at least as many food items as items the app doesn't recognise**. Otherwise it's a plain list.

- **Food** is an item whose aisle (from its name, or where the household moved it) is Produce, Bakery, Meat & Fish, Dairy & Eggs, Pantry, Frozen, Snacks & Sweets or Drinks.
- **Not recognised** is an item in Other.
- **Household and Personal care count for neither side.** Light bulbs, batteries, bin bags, plasters and sunscreen are sold at the supermarket, the DIY shop and the chemist alike, so they say nothing about which shop the list is for. Counting them as groceries is exactly what puts the DIY list into aisles today; counting them against would turn "milk, bread, bin bags, washing-up liquid" into a plain list.
- **At least as many, not more than:** the status quo is aisles, so a tie keeps it.
- **The costly mistake is covered another way.** A grocery list shown plain would lose the walking order its household set up, and the word list misses brand names (Weetabix, Hobnobs, Lurpak). So a saved order keeps aisles. A looser threshold was tried in review; it put a six-item mixed list into four cards of one or two rows, which is what plain lists are for.
- **A saved aisle order** (Sort aisles) is the household saying this list is for a supermarket, so it keeps aisles while it has any food (refilled with only things the app doesn't know, it would show a lone Other heading).
- **At least 2 food items:** with one grocery item, an aisle card is a heading over one row, and a plain list reads the same.

How common lists come out:

| List                                                                    | Food | Other | Shows  |
| ----------------------------------------------------------------------- | ---- | ----- | ------ |
| Demo Groceries (17 items, toilet paper among them)                      | 16   | 0     | aisles |
| Saturday BBQ                                                            | 8    | 0     | aisles |
| milk, bread, bin bags, washing-up liquid                                | 2    | 0     | aisles |
| DIY: outlet cover, light bulb, battery, wall plugs                      | 0    | 2     | plain  |
| Demo Hardware store: light bulbs, picture hooks, bin bags               | 0    | 1     | plain  |
| Demo Drugstore: sunscreen, plasters, deodorant                          | 0    | 0     | plain  |
| Presents: Lego set, scarf, book voucher                                 | 0    | 3     | plain  |
| Mixed: milk, bread, light bulb, outlet cover, wall plugs, birthday card | 2    | 3     | plain  |
| milk, bread, Weetabix, Hobnobs, Lurpak, Yorkshire Tea (brands)          | 3    | 3     | aisles |
| Any list whose aisles someone sorted (Sort aisles)                      | –    | –     | aisles |

An empty list is plain; it has nothing to sort.

### Flipping

The guess **counts every item on the list, waiting and ticked**. Ticking and unticking never change what's on a list, only whether it's in the basket, so a list can't change shape in the shop as things go in the basket. Only adding, renaming, removing and clearing ticked items can change it, and each of those crosses the line at most once: the list changes shape at the moment someone changes what's on it, while they're looking at it.

That leaves a housemate adding from home while someone is in the shop. So **while a trip is running on the list, the guess is held** as this device first saw it during the trip (in memory, by trip id; `holdForTrip`), once the household's moved items are as known as they'll get (loaded, failed, or waiting for a connection), so a guess made a moment before they load isn't kept. The shopper's list can't regroup under their thumb; once the trip ends, the items decide again. A choice made in the ⋯ menu still applies at once, and during a trip it's always stored as the choice, never as null: each phone holds its own shape for the trip, so only a stored choice shows the same on all of them.

I considered hysteresis (sort at more than half, stop sorting below a third). It needs to remember what the list was showing. Kept per device, two housemates would see the same list differently; kept on the server, the app would write every time someone adds an item. Counting every item, plus the hold during a trip, gives the stability that matters (in the shop) without either. A list that keeps sitting on the line is what the override is for.

A new grocery list starts plain and becomes aisles at its second food item. That's the moment its first heading would appear today anyway (today, one item already gets a heading).

### The override

The list's ⋯ menu gets one item, next to Rename list and Sort aisles:

- **Show A to Z** on a list showing aisles (a sheet icon);
- **Show in aisles** on a plain list (the aisle tag icon).

"Show", not "sort": the menu already has Sort aisles, which orders the aisles, and two kinds of sort side by side read as one.

It's stored per list, like `shopping_list.aisle_order`: `shopping_list.sort_by_aisle`, a nullable boolean. **Null means "decide by the items".** Choosing what the items already say stores null, so a list someone set and set back follows its items again. The choice holds for everyone in the household, and arrives on their phones through live updates on the `shopping` topic.

It's a change (`defineChange`), so it works offline, and its toast offers Undo, which puts back what was stored before (null included):

- "Hardware store shows aisles now" · "For everyone" · Undo
- "Groceries shows A to Z now" · "For everyone" · Undo

The list fades in again in its new shape.

A list someone set to "Show in aisles" shows aisles even when the app knows none of its items, as one card headed Other: that's what they asked for, and "Show A to Z" is one tap away. Showing a plain list in aisles also brings back Sort aisles and the Aisle field, which is how someone teaches the app their brand names: put Weetabix in Pantry once and it's food on every list.

### On a plain list

Everything that talks supermarket follows the list:

- **The list:** one card without a heading, items A to Z, ticked ones at the bottom, latest first, as in an aisle card (today's headerless card).
- **The add field's hint:** just "Add to Hardware store". On a list with aisles, and on an empty list (where people learn quick add), it stays 'Add to Groceries, e.g. "2 milk"'. An example taken from the list's own items was tried first: long names cut it off on a phone, and it suggested something already on the list.
- **The dock's preview** while typing says "Adds Screws · 10", without "to Other".
- **Sort aisles** leaves the ⋯ menu, and the link under the cards goes.
- **The edit sheet** has no Aisle field.
- **Buy again's sheet** on that list shows past buys in one card, "Bought before", with no icon and no count (like the list's own card, and Running low), instead of aisle cards. Running low stays as it is. Its "add what I typed" card has no second line rather than an aisle; its title says it all.
- **Send to list** from Meals says nothing about aisles; nothing changes there.

### After

![After: the DIY list](plain-lists/after-diy.light.png) ![After: its ⋯ menu](plain-lists/after-diy-menu.light.png) ![After: shown in aisles, with Undo](plain-lists/after-diy-sorted.light.png) ![After: the mixed list](plain-lists/after-mixed.light.png) ![After: Buy again on the Drugstore](plain-lists/after-drugstore-buy-again.light.png) ![After: Groceries, unchanged](plain-lists/after-groceries.light.png)

### Older apps

Installed apps keep running the previous build for a while (CODING_STANDARDS.md, "Older apps").

- **What they show:** they ignore `sortByAisle` and sort by name as before, so a list set to "Show A to Z" still shows aisle cards there, and a DIY list still shows its Household card. That's how every list looks today, so it's true, just not the new behaviour. It ends when the app switches to the new version.
- **What they send:** they never send `sortByAisle`. Renaming a list and sorting its aisles go through their own routes (`PATCH /lists/:id`, `PUT /lists/:id/aisle-order`), which don't touch the column, so an older app can't undo a housemate's choice. An API test sends both older requests and checks the choice stays.
- **A cached list from the older build** has no `sortByAisle`; the app reads a missing one as null.

### API

```diff
 GET /api/shopping/lists/:listId
+  list.sortByAisle: boolean | null      # null: decided by its items. Older apps ignore it.
+PUT /api/shopping/lists/:listId/sort-by-aisle  { sortByAisle: boolean | null }  → 204
```

The route answers 404 `LIST_NOT_FOUND` for another household's list, like the others. The guess itself runs only in the app: it needs the household's moved items and the word list, both already there, and works offline.

### Web

- `features/shopping/plain-lists.ts`: the guess (`sortsIntoAisles`, held during a trip), what switching stores (`aisleChoiceFor`) and the add field's hint (`addHint`). Pure, with tests.
- `aisles.ts`: an `Aisles` carries `sorted`; `listAisles(choices, list)` puts the household's moves, the list's order and the guess together. `inAisles` gives one group (no aisle) when it's not sorted, so the list and Buy again follow without knowing why.
- `shopping.changes.ts`: `shopping/sort-by-aisle` and `shopping/switch-aisles` (with Undo), both ordered.
- `shopping-commands.ts`: `switchAisles` decides what to store (null when it matches the guess) and what the toast says.

## How it's tested

- `plain-lists.test.ts`: every row of the table above, ties, the 2-item floor, moved items counting, ticked items counting, the override both ways, and the hint.
- `shopping-commands.test.ts` with a real `QueryClient`: switching stores the opposite of what shows, stores null when it matches the guess, offers Undo, and Undo puts back what was there.
- The commands' tests run the real changes: the change shows at once, and a list cached without the field reads as null.
- `buy-again.test.ts` and `shopping-items.test.ts`: one card without an aisle on a plain list.
- API (`shopping-aisles.test.ts`): set and reset for the household, 404 for another household, and an older app's rename and aisle sort leaving the choice alone.
- `pnpm screenshots --scene plain-lists`: Groceries, the DIY list (list, ticked items, typing, edit sheet, ⋯ menu, shown in aisles by the override), the Drugstore and its Buy again sheet, and a mixed list, in light and dark; `--tap-targets` on the scene and `--focus-rings` on the list.

### Budget

The precache (`lint/bundle-size-allowlist.json`, shrink-only) had 0.5 KiB left; this adds about 3 KiB. The What's new page (`/household/whats-new`) now leaves the precache and is kept once fetched (`apps/web/offline-files.ts`): it's opened from the toast after a new version arrives, which needed a connection, and its button looks for a newer one. The notes themselves stay precached for the toast. The menu icons are ones the precache already holds, since a new Phosphor icon costs about 2 KiB.

## Later

- Aisles for other shops: a DIY shop's sections (paint, electrical, fixings) would need their own word lists, and a way to know which shop a list is for.
- A type chosen when making a list: one more choice at the moment people least want one. The guess plus the override should make it unneeded; worth revisiting if the override turns out to be used a lot.
- Word lists in other languages: a Dutch household's groceries are all "not recognised", so their lists become plain. That's honest (today they'd show one headerless card anyway), and sorting them comes with the word lists.
