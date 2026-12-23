# Proposal: a denser shopping list for the aisle

Status: built on this branch, except its manual VoiceOver and TalkBack pass ([Tests](#tests)), which still has to be done on real phones before release. As built, the aisles and the cart come from `listBoard` (`list-board.ts`), the cart's holds and words from `list-cart.ts`, and the timing from `lib/settling.ts`; a housemate's trip also moved into the list's bar. The [prototype](#prototype) patch is kept for the record and no longer applies. Area: Shopping (`apps/web/src/features/shopping/`). Web only: no API, stored data or `defineChange` change.

## The problem

The list page (`/lists/:listId`) is the screen people use most, and they use it one-handed in a supermarket aisle (PRODUCT.md, "Users"). Today it spends much of its height on chrome rather than on things to buy.

Measured on the demo household at phone size (412 × 839 CSS px, `pnpm screenshots`; heights in CSS px):

|                                                            | Today                                                        | What it costs                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------- |
| Groceries, 17 items (14 to get, 3 ticked, 8 aisles)        | **1,744px** page, 2.1 screens; 7 items to get above the dock | the aisle cards alone are ~1,240px                    |
| A 42-item weekly shop over 10 aisles (`--scene long-list`) | **3,112px**, 3.7 screens; 9 items above the dock             |                                                       |
| Aisle card                                                 | 48px header (28px icon chip, title, "N left") + 12px gap     | ~60px per aisle before its first item                 |
| Single-item aisle (Pantry, Frozen, Household on Groceries) | 108px for one 48px row                                       | over half the card is header                          |
| Row                                                        | 48px (`min-h-12`)                                            | the tap target needs 44px                             |
| Ticked item                                                | stays crossed out in its aisle                               | done things sit between you and the next thing to get |
| Added-by avatar                                            | on 11 of 14 open rows in a two-person household              | on your own trip, the most common mark says the least |
| Clear / Done shopping                                      | after every card, the Sort link and a two-line hint          | the last thing on a long page                         |

Screenshots (today): [Groceries](shopping-list-density/before-list.light.png) ([dark](shopping-list-density/before-list.dark.png)) · [long list, first screen](shopping-list-density/before-long-list-first-screen.light.png) · [trip](shopping-list-density/before-trip-new-since-you-left.light.png) · [trip, all ticked](shopping-list-density/before-trip-all-ticked.light.png) · [a housemate ticks Oat milk](shopping-list-density/before-housemate-ticked.light.png).

The aisle grouping is right: it's what makes the list walkable. What's too heavy is giving every aisle a whole card, and keeping what's done in the way of what isn't.

## Goals

1. More of the list on screen: the same list in noticeably less height, and more items to get on the first screen.
2. You always know which aisle you're in, even mid-scroll.
3. Things to get come first; the trolley is one row until you need it.
4. **Nothing moves under your thumb** that you didn't move, and nothing is lost: a wrong tick stays easy to take back, and a housemate's tick is still seen.
5. Nothing gets harder: 44px targets, WCAG AA in both themes, reduced motion, screen readers, keyboard, zoom and left-handed mode.
6. Calm: the page gets quieter, not busier.

Non-goals: how items are sorted into aisles, quick add, Buy again, the trip's API, the list overview.

## The design

### Layout: one card, aisles as sticky labels

All items still to get sit on **one card** (`rounded-[20px] bg-card shadow-card`, clipped, as the aisle cards are today). Each aisle starts with a **slim label** instead of a card header:

- **Words only:** the aisle's name (`text-sm leading-5 font-[750]`, normal width, `--foreground`: `GroupHeading`'s type) then, in `font-medium text-muted-foreground`, "· 2 left". The count is in words, beside the name, away from the amounts and ticks, so "2" can't be read as a quantity. No icon: the 16px icon pushed the name 24px right of the item names, and at this size it added noise rather than recognition; the category icons stay in Buy again and the aisle sheets.
- **Aligned with the names:** 16px in (55px in left-handed mode), the same column as the item names.
- **A band, not a hole:** an opaque `color-mix(in srgb, var(--muted) 60%, var(--card))` fill (sRGB keeps it on the warm neutrals; mixing in OKLCH drifted it faintly pink) with `--border` hairlines above and below. In light it reads as the canvas gap between today's cards at a third of the height; in dark it's a step _lighter_ than the card (`--muted` is lighter than `--card` there), a neutral grey, not a black stripe. The first label drops its top hairline against the card's edge.
- **Sticky:** `position: sticky` right under the list's compact header, so while you scroll through Dairy & Eggs its label stays pinned until Pantry's label takes its place. The header measures its own bottom edge (a `ResizeObserver` in `CompactHeader` writes `--compact-header-bottom` on `<html>`, through the CSSOM, which the CSP allows), so safe areas, text size, the `lg:` layout and a header without its meta row all just work; nothing copies its height by hand.
- **Where it meets the header:** the label pins to the header's bottom edge. The header's rounded bottom corners show what scrolls beneath them, as on every page with a compact header today; the label's band doesn't reach into them.
- `min-h-8 py-1.5` and wrapping text, so large text and text-spacing overrides grow the label rather than clipping it.
- **Short viewports** (landscape, big text, 200% zoom; `max-height: 500px`): labels don't stick, so header, label and dock don't eat the screen ([480px tall, left-handed](shopping-list-density/after-aisle-scroll-short-left.light.png)).
- **Desktop (`lg:`):** the header floats 1rem down and the label pins under it there ([1280px wide, left-handed](shopping-list-density/after-aisle-scroll-scrolled-desktop-left.light.png)).
- **No area colour in the band**, on purpose: the slab above, the ticks and the dock carry basil; the labels stay neutral so the list reads calm (PRODUCT.md: calm over loud).
- **One aisle, or none recognised:** no labels at all; the header names the list.

Screenshots (after): [Groceries](shopping-list-density/after-list.light.png) ([dark](shopping-list-density/after-list.dark.png)) · phone viewport [top](shopping-list-density/after-aisle-scroll-top-right.light.png), [scrolled, Dairy & Eggs pinned](shopping-list-density/after-aisle-scroll-scrolled-right.light.png) ([dark](shopping-list-density/after-aisle-scroll-scrolled-right.dark.png)) · [long list, first screen](shopping-list-density/after-long-list-first-screen.light.png) ([page](shopping-list-density/after-long-list-page.light.png)).

### Row anatomy

- Rows go from 48px to **44px** (`min-h-11`): the tick's 44px target sets the row height; the name's edit button stretches to fill it.
- Everything else stays: name (17px), amount, round tick on the thumb side, hairline between rows inset to the text.
- The row's hairline (`::before`) gets `pointer-events: none`. At 48px it silently took 1px of the edit button's taps; at 44px that 1px breaks the 44px rule (`pnpm screenshots --tap-targets` caught it). This fix is worth shipping on its own.

### Ticked items: one "In cart" card

- A tick behaves as today for 2.5s: crossed out in place, untickable where it is (`useSettlingItems`). Then the row **folds away out of its aisle** into a single **In cart** card below the list, and an aisle with nothing left folds away with its label in the same motion (`data-settle-group`, as on Chores and To-dos).
- **A housemate's tick is held the same way.** When Noor ticks Oat milk, it stays where it is, crossed out with "Noor" and her `MemberMark`, and folds away with your own ticks. Their tick joins the wait already running rather than restarting it, so a busy second shopper never keeps your own ticks from folding; it gets a wait of its own only when none is running, and at least 1.2s on screen either way. Rows never jump up under your thumb because of someone else ([held in place](shopping-list-density/after-housemate-ticks-held-in-place.light.png) → [folded into the cart](shopping-list-density/after-housemate-ticks-folded-into-cart.light.png)). Today their tick already moves the row to the bottom of its card at once; this is calmer than today, not only than the first draft.
- **Nothing folds under a finger or a moving page.** A press anywhere or a scroll restarts the 2.5s wait (`useSettlingItems`), so a row never vanishes from under a reaching thumb, whoever ticked it.
- **Folds above the view don't pull the list up.** Rows that leave from above what you can see (above the top of the view, or hidden under the header or the pinned label) go at once, without the fold, and the page scrolls back by their height, so what you're looking at stays put. An aisle only partly hidden counts as hidden: it goes at once too, and nothing below it moves (`splitAtViewTop`). iOS Safari has no CSS scroll anchoring, so this can't be left to the browser. The `housemate-ticks` scene turns Chromium's anchoring off, has Noor tick an item scrolled out of view above, and fails if the row you're looking at moves; it does fail without this ([after the fold above](shopping-list-density/after-housemate-ticks-folded-above-view.light.png)).
- **In cart** is a shadcn `Collapsible` (Base UI), folded by default to one header, its text in the rows' 16px column: "In cart · 4", and under it **"Last in: Oat milk (Noor)"**, the latest tick _by a housemate_, so yours can't hide theirs (`cartPreview`, tested). Off your own trip, with no housemate's tick, it shows your own latest; on your trip it shows only housemates' ticks, since yours are what you just did. A tap opens it, latest tick first; each row there looks as a ticked row does today ("You"/"Noor", `MemberMark`, the unsynced clock when offline).
- **Unticking in the cart** holds the row in the cart for its 2.5s too, then it goes back to its aisle; it never jumps out from under the finger that unticked it.
- **Undoing a wrong tick:** within 2.5s (longer while your finger is down or the page is moving), tap it again where it is (1 tap, as today). Later: In cart sits right after the last aisle still to get; tap it, untick (2 taps). Early in a long shop that's a scroll of several screens (the 42-item list puts it about three screens down); it gets closer as aisles empty, and the header's count and "Last in" say what's there without going. No toast: a tick shows on screen, and DESIGN.md keeps toasts for what doesn't.
- This replaces per-aisle folding (`category-folds.ts`): an aisle doesn't need to fold when it's done, because it's gone.

### Clear and Done shopping

- The clear button lives **inside In cart**, and shows **only while In cart is open, or once everything is ticked**. Mid-shop, with the card folded, there's no button for a stray thumb to clear the list (and end the trip) by accident.
- With everything ticked, the aisles card is gone and In cart shows **Done shopping** (on your trip) or **Clear N ticked**, right under the trip bar, in the upper middle of the screen ([trip, all ticked](shopping-list-density/after-trip-all-ticked.light.png) · [dark](shopping-list-density/after-trip-all-ticked.dark.png)). Today it's at the foot of a 1,541px page.
- The hint is one line: "Clears them for everyone" (on your trip, "…and ends your trip"); the full sentence with the names stays for screen readers. On your trip the trip bar says "All ticked" (no longer "Done shopping is below", with the button just beneath), so the card doesn't say "Everything's in the basket" a second time; off a trip it does.
- "Sort aisles to match your shop" shows only while there's something left to get in more than one aisle.
- The count is one number everywhere: In cart's header and "Clear N ticked" both count every ticked item, including ticks still settling in their aisle.

### During your own trip

- Added-by avatars are hidden on your own trip, except on items marked **New** (`showsAddedBy` in `shopping-trip.ts`, tested). Screen readers still hear "Added by Sam" in the tick's description, and the edit sheet still says it. Housemates at home, and you when not on a trip, see the avatars as today (principle 3: shared, but personal).
- "2 new since you left" brings each New item into view as today; it now lands clear of the header _and_ the pinned label (see scroll-padding below). Screen stays on and haptics are unchanged ([trip](shopping-list-density/after-trip-new-since-you-left.light.png) · [dark](shopping-list-density/after-trip-new-since-you-left.dark.png)).

### Left-handed mode

Labels follow the ticks: in left-handed mode label text starts at 55px, in line with the item names, as the row hairlines already do. [Top](shopping-list-density/after-aisle-scroll-top-left.light.png) · [scrolled](shopping-list-density/after-aisle-scroll-scrolled-left.light.png) · [dark](shopping-list-density/after-aisle-scroll-scrolled-left.dark.png).

### Light and dark, contrast

No new colour tokens. The label band is about `#f4f3ef` in light and `#1f2125` in dark (60% `--muted` over `--card`). Contrast, computed (sRGB mix): the aisle name (`--foreground`) 15.8:1 light, 14.4:1 dark; "· 2 left" (`--muted-foreground`) 5.8:1 light, 6.6:1 dark. In cart's preview line is muted text on card, as today. The band and its hairlines aren't the only boundary: the label text marks each aisle.

### Motion and reduced motion

No new motion. Settled rows and emptied aisles fold with `useSettlingItems`' 300ms fold (none under reduced motion: they simply go). In cart opens with the Collapsible panel's height transition (none under reduced motion). Sticky labels don't animate.

### Screen readers and keyboard

- **Structure:** each aisle is an `<h2>` ("Dairy & Eggs, 2 to get": the visible "· 2 left" is `aria-hidden`, the words are `sr-only`) above a `<ul>` labelled by it. Not a `<section>`: eight aisles shouldn't be eight landmarks; heading navigation walks them. In cart is one `<section aria-label="In cart">` whose `<h2>` holds the Collapsible trigger, read as "In cart · 4 items, open to untick or clear, Last in: Oat milk (Noor), collapsed", so the way to Clear is named while its button is hidden.
- **Announcements:** a polite `<output>`, on the page from first paint and never remounted, says once, as things settle, "Oat milk moved to In cart", "Noor put Oat milk in the cart" (a housemate's, so it doesn't seem to move by itself), "3 moved to In cart" or "Oat milk back on the list" (`cartAnnouncement` in `shopping-items.ts`, tested). It's written 150ms after the change, once focus has moved, and a zero-width space flips at its end each time so the same words twice in a row are said twice; because VoiceOver can drop a polite message that lands in the same frame as a focus move. Nothing for clearing, whose toast says it. It isn't a toast, so DESIGN.md's toast rules are untouched.
- **Focus when a row goes:** `useKeptFocus` (`lib/use-kept-focus.ts`). When the focused row leaves the page (folded into the cart, back out of it, removed by a housemate), focus moves to the next row's tick in the same zone (the aisles card, or the cart), else the previous one, else the same item wherever it now is (In cart emptied by an untick → that item's tick in its aisle), else In cart's button (the aisles card emptied). It runs in a layout effect, after React changes the page and before paint, and only when the focused control itself was removed: a tap on empty space is left alone.
- **Focus not obscured (WCAG 2.2, 2.4.11):** on a page with aisle labels only (`:root:has([data-aisle-label])`; no other page changes), `<html>` gets `scroll-padding-block`: top = the measured header bottom + the **measured** height of the tallest label (`--aisle-label-h`, from a `ResizeObserver` in `useShoppingCard`; a label wrapped onto two lines by large text counts; 0 on short viewports, where labels don't stick), bottom = the dock (`--toast-bottom`, which already tracks the dock, the offline row and an open sheet). Tabbing up or down the list, or "2 new since you left", never leaves a tick under the header, a pinned label or the dock. `li[data-new]`'s hand-tuned 7rem margin goes. iOS VoiceOver moves its own cursor and may not honour `scroll-padding`: that's one of the manual checks below.

### Tap targets and focus rings

Every control keeps 44px: ticks 44 × 44, edit buttons 44px tall, In cart's header 48px. Labels aren't controls. `pnpm screenshots --tap-targets` and `--focus-rings` pass on every page and scene with the prototype, including the new scenes.

## What changes, by file

| File                                                                     | Change                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `features/shopping/components/ShoppingListPage.tsx`                      | One aisles card and In cart (`AislesAndCart`); the "No list ref" comment goes; Sort aisles link shown only while useful; one-line hint                                                                                                                                                                                                                                                 |
| `components/AisleGroup.tsx` (new)                                        | Aisle label and rows, `data-settle-group`                                                                                                                                                                                                                                                                                                                                              |
| `components/CategorySection.tsx`                                         | **Deleted**                                                                                                                                                                                                                                                                                                                                                                            |
| `components/InCart.tsx` (new)                                            | Collapsible In cart with the last tick and the clear button                                                                                                                                                                                                                                                                                                                            |
| `components/ShoppingItemRow.tsx`                                         | 44px, `before:pointer-events-none`, `showAddedBy`, `data-item-id`                                                                                                                                                                                                                                                                                                                      |
| `shopping-card.hooks.ts` (new)                                           | `useShoppingCard`: settling, housemate ticks held, unticks held in the cart, the measured label height, the announcement (150ms after the change)                                                                                                                                                                                                                                      |
| `shopping-items.ts` (+ test)                                             | `cardAndCart` (aisles and cart; an untick held in the cart keeps its place), `cartAnnouncement`, `newHousemateTicks` and `housemateHolds` (which incoming ticks to hold, and until when), `cartPreview` (In cart's "Last in"); `groupItems` **deleted**                                                                                                                                |
| `shopping-trip.ts` (+ test)                                              | `showsAddedBy`                                                                                                                                                                                                                                                                                                                                                                         |
| `category-folds.ts`, `.hooks.ts`, `.test.ts`                             | **Deleted**                                                                                                                                                                                                                                                                                                                                                                            |
| `lib/use-kept-focus.ts` (new, + `use-kept-focus.browser.test.tsx`)       | Focus kept on the list when its row goes                                                                                                                                                                                                                                                                                                                                               |
| `components/layout/AreaHeader.tsx`                                       | `CompactHeader` writes `--compact-header-bottom`                                                                                                                                                                                                                                                                                                                                       |
| `styles/globals.css`                                                     | `scroll-padding-block` under `:root:has([data-aisle-label])` only; `li[data-new]` margin                                                                                                                                                                                                                                                                                               |
| `lib/use-settling-items.ts`, `lib/settle-timing.ts` (new, + test)        | `holdOthers(id)` for someone else's change and a `steady` option, used only by the shopping list: a press or scroll restarts the wait, and rows leaving above the view go at once while the page scrolls back by their height. The decisions (`waitForOthers`, `splitAtViewTop`) are plain functions tested in Node. Chores and To-dos don't pass `steady` and behave exactly as today |
| `lib/whats-new.ts`                                                       | A note: "Lists are shorter: aisles are slim labels that stay at the top as you scroll, and ticked things gather In cart." (CODING_STANDARDS, What's new)                                                                                                                                                                                                                               |
| `e2e/screenshots.ts`, `e2e/scenes.ts`                                    | `shot(name, { viewport: true })` for a phone-height shot where sticky things stay put                                                                                                                                                                                                                                                                                                  |
| `e2e/scenes/aisle-scroll.ts`, `housemate-ticks.ts`, `long-list.ts` (new) | Pinned label right- and left-handed, failing unless its top is the header's bottom; a housemate's tick held then folded, and one above the view folding with scroll anchoring off, failing if the row you're looking at moves; a 42-item list                                                                                                                                          |
| `components/ShoppingTripBar.tsx`                                         | "All ticked" in place of "All ticked. Done shopping is below"                                                                                                                                                                                                                                                                                                                          |
| `e2e/scenes/shopping-trip.ts`                                            | Comment: aisles leave rather than fold                                                                                                                                                                                                                                                                                                                                                 |
| `apps/web/DESIGN.md`, `docs/features.md`                                 | The text in [Proposed docs text](#proposed-docs-text)                                                                                                                                                                                                                                                                                                                                  |

### Tests

- Node (`*.test.ts`, written in the prototype): `cardAndCart` (aisles, settling ticks, unticks held in the cart, empty aisles left out, one aisle unlabelled), `cartAnnouncement` (one, several, back, cleared, a housemate's), `newHousemateTicks` (a housemate's tick; nothing on first load, for your own from another device, for what was ticked already, for an untick or a removal), `cartPreview`, `showsAddedBy`.
- Browser Mode (written in the prototype): `lib/use-kept-focus.browser.test.tsx`, one test per case: tick → next tick; the last row → the previous one; the aisles card empties → In cart's button; an untick that empties the cart → the item's tick back in its aisle; a housemate removes the focused row; focus left alone when the focused row stays.
- In the real app (scenes, since Browser Mode runs without the app's CSS): `aisle-scroll` fails unless the pinned label's top is the header's measured bottom, right- and left-handed; `housemate-ticks` fails if a fold above the view moves what you're looking at, with Chromium's scroll anchoring off as on iOS (checked: it fails without the fix, by 44px); `long-list`. All run under `--tap-targets` and `--focus-rings` in CI. `pnpm test:e2e` can't run in a cloud session (no Docker); CI covers it.
- Node: `settle-timing.test.ts` (a housemate's tick starts its own wait, joins a running one, or tops one about to end up to 1.2s; which leaving rows fold and how far the page scrolls back, a row under the header or label counting as hidden).
- `aisle-scroll` also checks the label pins under the header at 1280px wide, and doesn't stick 480px tall.
- **Manual, a merge gate for stage 2**, recorded in this appendix: VoiceOver (iOS Safari) and TalkBack (Android Chrome). Tick and wait: where does focus land; is "moved to In cart" spoken (and spoken again when the same words repeat); does VoiceOver's cursor ever sit under the pinned label? If iOS ignores `scroll-padding` for its own cursor, `useKeptFocus` falls back to `scrollIntoView` with a margin. Also by hand: a fast flick through a long list on iOS (momentum keeps restarting the wait) shouldn't feel like ticks are stuck.
- Follow-up for the tooling: `--focus-rings` could also fail when a sticky or fixed layer covers the focused element, catching a 2.4.11 regression automatically.

### Shipping in stages

1. 44px rows and the hairline `pointer-events` fix. Small, visible, easy to revert.
2. The aisles card, sticky labels, In cart, held housemate ticks, focus and announcements, deleting `CategorySection` and `category-folds`, docs and the What's new note. One change, since the cart replaces folding.
3. Quieter avatars on your own trip.

### What stays

Aisle order and Sort aisles, item sorting (A–Z, ticked latest first), the edit sheet, quick add and Buy again, trip mode, live updates, offline ticks and their `MemberMark`, toasts and Undo.

## Older apps

None. Nothing the API sends or accepts changes, and no `defineChange` changes. An installed older build keeps its card layout until it switches to the new version, which announces the change once through What's new.

## How we'll know it worked

Scripted, re-run with `pnpm screenshots` on every change to this page:

| Measure                                                        | Today                          | Prototype                                                    | Target        |
| -------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------ | ------------- |
| Groceries page height                                          | 1,744px                        | 1,306px (−25%)                                               | ≤ 1,350px     |
| Items to get above the dock, Groceries                         | 7                              | 9                                                            | ≥ 9           |
| 42-item list page height                                       | 3,112px                        | 2,508px (−19%)                                               | ≤ 2,550px     |
| Items to get above the dock, 42 items                          | 9                              | 11                                                           | ≥ 11          |
| Trip with two New items                                        | 1,358px                        | 1,087px                                                      | ≤ 1,150px     |
| Trip, all ticked                                               | 1,541px                        | one screen, Done shopping in its upper middle                | one screen    |
| A housemate's tick moves rows under you                        | at once (to the card's bottom) | no: held, folds with yours, never under a finger or a scroll | never at once |
| A fold above the view moves what you see (no scroll anchoring) | n/a                            | 0px (44px without the fix)                                   | 0px           |
| Late undo of a wrong tick                                      | 1 tap (row in its card)        | 2 taps (open In cart, untick)                                | ≤ 2 taps      |
| `--tap-targets`, `--focus-rings`                               | pass                           | pass, incl. new scenes                                       | pass          |

In use: there's no analytics and none is added. After the household that uses the app most has done a week's shops with it, ask whether they lost their place, missed an item, or couldn't find something they ticked, whether "Last in" told them what a housemate had got, and whether anything moved under their thumb; any "where did X go" means the cart or its announcement needs another look. Then a manual pass with VoiceOver (iOS) and TalkBack: tick, wait for the row to settle, and check where focus lands and what's said.

## Proposed docs text

For `apps/web/DESIGN.md` when stage 2 merges:

- Colour table, `--card`: use "cards, the shopping list card and In cart".
- Components, replacing the `ShoppingItemRow` entry: "`ShoppingItemRow`: one 44px line. Tapping the name or amount opens the edit sheet; the round tick sits on the thumb side. Ticked items show "You" or the housemate's first name beside the tick plus `MemberMark`. Unticked items someone else added carry that housemate's `UserAvatar` (`sm`, 20px) after the name, except on your own trip, where only New items do (`showsAddedBy`); the checkbox's description always says "Added by Sam"."
- Components, new: "Shopping list card (`AisleGroup`, `InCart`): what's still to get sits on one card, each aisle under a slim sticky label (`GroupHeading` type, the aisle name then "· N left" muted, a band of 60% `--muted` over `--card` mixed in sRGB, `--border` hairlines) pinned under `CompactHeader`'s measured bottom (`--compact-header-bottom`). Ticked items settle, then fold into In cart, a `Collapsible` below the card showing the count and the latest housemate's tick, with Clear or Done shopping inside it. Shopping keeps a card where Chores and To-dos use `Group` on the canvas: a supermarket list is walked aisle by aisle, and one card keeps the aisles one object."
- Motion, the settling paragraph: add "Nothing folds while a finger is down or the page is scrolling, and rows that leave from above the view go without the fold while the page scrolls back by their height, so what's on screen stays put."

For `docs/features.md`, Shopping lists: "grouped into category cards" → "grouped under aisle labels on one card"; "once every item in a category is ticked and settled, the card folds to its header until tapped" → "ticked items settle, then move to In cart, and an aisle with nothing left goes"; "the link under its cards" → "the link under the list"; and in the ticked paragraph, that a housemate's tick is held in place like your own and folds with yours.

## Prototype

A throwaway prototype of this design was built in the web app for the "after" screenshots. It's saved as [`shopping-list-density/prototype.patch`](shopping-list-density/prototype.patch), not merged: apply it with `git apply` to try it. Every new piece is marked `PROTOTYPE` in its comments. It includes the Node and Browser Mode tests above and the three scenes, and passes `pnpm typecheck`, `pnpm lint`, `pnpm test:web` for shopping, chores, todos and settle-timing (231), `pnpm test:browser` (15), `--tap-targets` and `--focus-rings` on every page and scene. It deletes `CategorySection`, `category-folds` and `groupItems` (so `knip` passes with it applied), but doesn't write the docs text above into place or add the What's new note; the `PROTOTYPE` markers come out when it merges.

## Appendix: review rounds

Four reviewers, each reading this document, the screenshots and the prototype through one lens: **Product/UX** (one-handed in an aisle), **Visual design** (DESIGN.md, the warm and calm brand), **Accessibility** (screen readers, focus, targets, contrast, motion, left-handed), **Engineering** (architecture, lint, tests, safe shipping).

| Round | Product/UX | Visual design | Accessibility | Engineering |
| ----- | ---------- | ------------- | ------------- | ----------- |
| 1     | 7          | 7             | 7             | 6.5         |
| 2     | 8.5        | 8.5           | 8.5           | 8           |
| 3     | 9          | 8.5           | 9             | 8.5         |
| 4     | **9**      | **9**         | **9**         | **9**       |

**Round 1 → 2, what changed:**

- Housemate ticks are held in place and fold with yours; In cart's header shows the last tick and who made it (Product, Engineering).
- The clear button shows only with In cart open or everything ticked; Sort aisles hides when there's nothing to sort; one-line hint, said once (Product, Visual).
- Unticks in the cart stay there while they settle; one count for In cart and Clear; late-undo steps written down (Product, Engineering).
- Labels: words only, aligned with the item names, "· N left" in words, `GroupHeading` type, an opaque band that's lighter than the card in dark mode, `min-h-8` with wrapping, not sticky on short viewports, no labels for a one-aisle list (Visual, Accessibility, Product).
- In cart built on shadcn's `Collapsible`, with a small muted icon (Visual).
- Header height measured, not copied; `scroll-padding-block` for focus not obscured; `useKeptFocus`; a polite announcement as things move; aisles are headings, not landmarks (Accessibility, Engineering).
- Decisions moved into tested plain modules (`cardAndCart`, `cartAnnouncement`, `showsAddedBy`); page state into `shopping-card.hooks.ts`; lint clean (Engineering).
- File table completed (deletions, What's new, docs lines), browser tests named, staged shipping, scripted measures with targets, a 42-item list and a housemate-tick scene (Engineering, Product).
- Kept, with reasons: no toast for a tick (DESIGN.md's toast rules); the header's rounded corners show what scrolls under them, as on every compact-header page.

**Round 2 → 3, what changed:**

- Nothing folds while a finger is down or the page is scrolling; rows leaving from above the view go at once and the page scrolls back by their height, proven by a scene that fails without it (Product).
- A housemate's tick joins your running wait instead of restarting it, with a 1.2s floor, so a busy second shopper can't stall your folds; which ticks to hold is now `newHousemateTicks`, tested (Engineering).
- In cart: "Last in: Oat milk (Noor)", preferring a housemate's tick, only housemates' on your own trip (`cartPreview`, tested); no icon, so its text shares the rows' 16px column; its trigger names "open to untick or clear" (Product, Visual, Accessibility).
- The label band mixes in sRGB, staying on the warm neutrals; proposed DESIGN.md and features.md text written out (Visual).
- The label height is measured too, so a wrapped label still keeps focus clear; scroll-padding applies only on pages with aisle labels (Accessibility, Engineering).
- Announcements say who ("Noor put Oat milk in the cart"), are written 150ms after focus moves, from an `<output>` that's always on the page (Accessibility).
- Browser Mode tests for `useKeptFocus` written and passing; the label-under-header check runs in the real app (Accessibility, Engineering).
- "All ticked" on the trip bar; the honest distance to In cart early in a long shop (Visual, Product).

**Round 3 → 4, what changed:**

- The settle timing is plain, tested functions (`waitForOthers`, `splitAtViewTop` in `lib/settle-timing.ts`); the new behaviour is a `steady` option only the shopping list passes, so Chores and To-dos are untouched; listeners subscribe once; `hold` renamed `holdOthers` (Engineering).
- "Above the view" now starts under the pinned label as well as the header; a cancelled fold clears its pending scroll-back (Product).
- The scrolled screenshots show Dairy & Eggs pinned over its rows again (the scene adds items so it can scroll there), and `aisle-scroll` now also checks desktop width and a short viewport, with a shot of the latter (Visual, Accessibility).
- The same announcement twice in a row is said twice (Accessibility).
- The VoiceOver and TalkBack pass is a stated merge gate for stage 2; the area-colour suggestion declined, with the reason (Accessibility, Visual).
- Screenshots palette-compressed, 9MB → 3.5MB.

**Round 4: every reviewer at 9/10, no must-haves left.** Polish done after it: the scenes add capitalised items, and the left-handed desktop and short-viewport shots say so in their names. Left for stage 2 and after, from the reviewers' nice-to-haves:

- The VoiceOver and TalkBack pass (a merge gate), and a by-hand check on an iPhone that momentum scrolling doesn't make folds feel stuck and the scroll-back doesn't flicker.
- `--focus-rings` failing when a sticky or fixed layer covers the focused element.
- Removing the `PROTOTYPE` markers; landing the three stages as separate PRs.
- At `lg`, the floating compact header is rounded on all four corners, so a row hairline shows above it and a pinned band meets its rounded bottom with square ends. That's how the header already behaves with any content, not new here, but worth a follow-up.

**Code review of the prototype** (after round 4), all fixed in `prototype.patch`:

- A housemate's tick was held one render late (in a layout effect), so for that render it sat in the cart and screen readers heard "Eggs back on the list". Holds are now worked out while rendering (`housemateHolds`, tested), so the row never leaves its aisle and the right words are said.
- `useKeptFocus` and the label-height measuring subscribed once, on mount, so a list opened empty (or emptied by Done shopping) and filled again lost both. They now start again when their element comes back.
- Going straight from one list to another carried the old list's ticks and cart into the new one, which then held and announced all of the new list's ticks. The page is now keyed on the list.
- An untick held in the cart re-sorted by when the item was added, so it jumped within the cart; it now keeps its place (`cardAndCart` takes when it had been ticked).
- A flick during the 300ms fold was undone when the scroll-back landed; the scroll-back now starts from where the page is when it's applied.
- `CategorySection`, `category-folds` and `groupItems` deleted from the prototype; the focus fallback tries In cart's button before the first tick; the header re-measures when it moves at the `lg` breakpoint without changing size.
