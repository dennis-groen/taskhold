# Proposal: a denser shopping list for the aisle

Status: proposal, revised after review (see the [appendix](#appendix-review-rounds)), with a throwaway prototype ([Prototype](#prototype)). Area: Shopping (`apps/web/src/features/shopping/`). Web only: no API, stored data or `defineChange` change.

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
- **A band, not a hole:** an opaque `color-mix(in oklch, var(--muted) 60%, var(--card))` fill with `--border` hairlines above and below. In light it reads as the canvas gap between today's cards at a third of the height; in dark it's a step _lighter_ than the card (`--muted` is lighter than `--card` there), not a black stripe. The first label drops its top hairline against the card's edge.
- **Sticky:** `position: sticky` right under the list's compact header, so while you scroll through Dairy & Eggs its label stays pinned until Pantry's label takes its place. The header measures its own bottom edge (a `ResizeObserver` in `CompactHeader` writes `--compact-header-bottom` on `<html>`, through the CSSOM, which the CSP allows), so safe areas, text size, the `lg:` layout and a header without its meta row all just work; nothing copies its height by hand.
- **Where it meets the header:** the label pins to the header's bottom edge. The header's rounded bottom corners show what scrolls beneath them, as on every page with a compact header today; the label's band doesn't reach into them.
- `min-h-8 py-1.5` and wrapping text, so large text and text-spacing overrides grow the label rather than clipping it.
- **Short viewports** (landscape, big text, 200% zoom; `max-height: 500px`): labels don't stick, so header, label and dock don't eat the screen.
- **One aisle, or none recognised:** no labels at all; the header names the list.

Screenshots (after): [Groceries](shopping-list-density/after-list.light.png) ([dark](shopping-list-density/after-list.dark.png)) · phone viewport [top](shopping-list-density/after-aisle-scroll-top-right.light.png), [scrolled, Dairy & Eggs pinned](shopping-list-density/after-aisle-scroll-scrolled-right.light.png) ([dark](shopping-list-density/after-aisle-scroll-scrolled-right.dark.png)) · [long list, first screen](shopping-list-density/after-long-list-first-screen.light.png) ([page](shopping-list-density/after-long-list-page.light.png)).

### Row anatomy

- Rows go from 48px to **44px** (`min-h-11`): the tick's 44px target sets the row height; the name's edit button stretches to fill it.
- Everything else stays: name (17px), amount, round tick on the thumb side, hairline between rows inset to the text.
- The row's hairline (`::before`) gets `pointer-events: none`. At 48px it silently took 1px of the edit button's taps; at 44px that 1px breaks the 44px rule (`pnpm screenshots --tap-targets` caught it). This fix is worth shipping on its own.

### Ticked items: one "In cart" card

- A tick behaves as today for 2.5s: crossed out in place, untickable where it is (`useSettlingItems`). Then the row **folds away out of its aisle** into a single **In cart** card below the list, and an aisle with nothing left folds away with its label in the same motion (`data-settle-group`, as on Chores and To-dos).
- **A housemate's tick is held the same way.** When Noor ticks Oat milk, it stays where it is, crossed out with "Noor" and her `MemberMark`, and folds away with your own ticks once you've stopped tapping for 2.5s. Rows never jump up under your thumb because of someone else ([held in place](shopping-list-density/after-housemate-ticks-held-in-place.light.png) → [folded into the cart](shopping-list-density/after-housemate-ticks-folded-into-cart.light.png)). Today their tick already moves the row to the bottom of its card at once; this is calmer than today, not only than the first draft.
- **In cart** is a shadcn `Collapsible` (Base UI), folded by default to one header: a small muted basket, "In cart · 4", and under it **what went in last and who ticked it** ("Oat milk · Noor"), so a housemate's tick is seen without opening anything. A tap opens it, latest tick first; each row there looks as a ticked row does today ("You"/"Noor", `MemberMark`, the unsynced clock when offline).
- **Unticking in the cart** holds the row in the cart for its 2.5s too, then it goes back to its aisle; it never jumps out from under the finger that unticked it.
- **Undoing a wrong tick:** within 2.5s, tap it again where it is (1 tap, as today). Later: In cart is right after the last aisle still to get, which mid-shop is rarely more than a screen away because finished aisles leave; tap In cart, untick (2 taps, plus that scroll). Today the same late undo is 1 tap but the ticked row can be anywhere in its card. No toast: a tick shows on screen, and DESIGN.md keeps toasts for what doesn't.
- This replaces per-aisle folding (`category-folds.ts`): an aisle doesn't need to fold when it's done, because it's gone.

### Clear and Done shopping

- The clear button lives **inside In cart**, and shows **only while In cart is open, or once everything is ticked**. Mid-shop, with the card folded, there's no button for a stray thumb to clear the list (and end the trip) by accident.
- With everything ticked, the aisles card is gone and In cart shows **Done shopping** (on your trip) or **Clear N ticked**, right under the trip bar, in the upper middle of the screen ([trip, all ticked](shopping-list-density/after-trip-all-ticked.light.png) · [dark](shopping-list-density/after-trip-all-ticked.dark.png)). Today it's at the foot of a 1,541px page.
- The hint is one line: "Clears them for everyone" (on your trip, "…and ends your trip"); the full sentence with the names stays for screen readers. On your trip the trip bar already says "All ticked", so the card doesn't say "Everything's in the basket" a second time; off a trip it does.
- "Sort aisles to match your shop" shows only while there's something left to get in more than one aisle.
- The count is one number everywhere: In cart's header and "Clear N ticked" both count every ticked item, including ticks still settling in their aisle.

### During your own trip

- Added-by avatars are hidden on your own trip, except on items marked **New** (`showsAddedBy` in `shopping-trip.ts`, tested). Screen readers still hear "Added by Sam" in the tick's description, and the edit sheet still says it. Housemates at home, and you when not on a trip, see the avatars as today (principle 3: shared, but personal).
- "2 new since you left" brings each New item into view as today; it now lands clear of the header _and_ the pinned label (see scroll-padding below). Screen stays on and haptics are unchanged ([trip](shopping-list-density/after-trip-new-since-you-left.light.png) · [dark](shopping-list-density/after-trip-new-since-you-left.dark.png)).

### Left-handed mode

Labels follow the ticks: in left-handed mode label text starts at 55px, in line with the item names, as the row hairlines already do. [Top](shopping-list-density/after-aisle-scroll-top-left.light.png) · [scrolled](shopping-list-density/after-aisle-scroll-scrolled-left.light.png) · [dark](shopping-list-density/after-aisle-scroll-scrolled-left.dark.png).

### Light and dark, contrast

No new colour tokens. The label band is about `#f4f3ef` in light and `#1f2125` in dark (60% `--muted` over `--card`). Contrast, computed: the aisle name (`--foreground`) 15.8:1 light, 14.4:1 dark; "· 2 left" (`--muted-foreground`) 5.8:1 light, 6.6:1 dark. In cart's preview line is muted text on card, as today. The band and its hairlines aren't the only boundary: the label text marks each aisle.

### Motion and reduced motion

No new motion. Settled rows and emptied aisles fold with `useSettlingItems`' 300ms fold (none under reduced motion: they simply go). In cart opens with the Collapsible panel's height transition (none under reduced motion). Sticky labels don't animate.

### Screen readers and keyboard

- **Structure:** each aisle is an `<h2>` ("Dairy & Eggs, 2 to get": the visible "· 2 left" is `aria-hidden`, the words are `sr-only`) above a `<ul>` labelled by it. Not a `<section>`: eight aisles shouldn't be eight landmarks; heading navigation walks them. In cart is one `<section aria-label="In cart">` whose `<h2>` holds the Collapsible trigger, read as "In cart · 4 items, Last ticked: Oat milk · Noor, collapsed".
- **Announcements:** a polite `<output>` says once, as things settle, "Oat milk moved to In cart", "3 moved to In cart" or "Oat milk back on the list" (`cartAnnouncement` in `shopping-items.ts`, tested). Nothing for clearing, whose toast says it. An item never just vanishes.
- **Focus when a row goes:** `useKeptFocus` (`lib/use-kept-focus.ts`). When the focused row leaves the page (folded into the cart, back out of it, removed by a housemate), focus moves to the next row's tick in the same zone (the aisles card, or the cart), else the previous one, else the same item wherever it now is (In cart emptied by an untick → that item's tick in its aisle), else In cart's button (the aisles card emptied). It runs in a layout effect, after React changes the page and before paint, and only when the focused control itself was removed: a tap on empty space is left alone.
- **Focus not obscured (WCAG 2.2, 2.4.11):** `<html>` gets `scroll-padding-block`: top = the measured header bottom + the label's height, bottom = the dock (`--toast-bottom`, which already tracks the dock, the offline row and an open sheet). Tabbing up or down the list, or "2 new since you left", never leaves a tick under the header, a pinned label or the dock. `li[data-new]`'s hand-tuned 7rem margin goes.

### Tap targets and focus rings

Every control keeps 44px: ticks 44 × 44, edit buttons 44px tall, In cart's header 48px. Labels aren't controls. `pnpm screenshots --tap-targets` and `--focus-rings` pass on every page and scene with the prototype, including the new scenes.

## What changes, by file

| File                                                                     | Change                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `features/shopping/components/ShoppingListPage.tsx`                      | One aisles card and In cart (`AislesAndCart`); the "No list ref" comment goes; Sort aisles link shown only while useful; one-line hint                                                                                                                                                         |
| `components/AisleGroup.tsx` (new)                                        | Aisle label and rows, `data-settle-group`                                                                                                                                                                                                                                                      |
| `components/CategorySection.tsx`                                         | **Deleted**                                                                                                                                                                                                                                                                                    |
| `components/InCart.tsx` (new)                                            | Collapsible In cart with the last tick and the clear button                                                                                                                                                                                                                                    |
| `components/ShoppingItemRow.tsx`                                         | 44px, `before:pointer-events-none`, `showAddedBy`, `data-item-id`                                                                                                                                                                                                                              |
| `shopping-card.hooks.ts` (new)                                           | `useShoppingCard`: settling, housemate ticks held, unticks held in the cart, the announcement                                                                                                                                                                                                  |
| `shopping-items.ts` (+ test)                                             | `cardAndCart` (aisles and cart), `cartAnnouncement`                                                                                                                                                                                                                                            |
| `shopping-trip.ts` (+ test)                                              | `showsAddedBy`                                                                                                                                                                                                                                                                                 |
| `category-folds.ts`, `.hooks.ts`, `.test.ts`                             | **Deleted**                                                                                                                                                                                                                                                                                    |
| `lib/use-kept-focus.ts` (new, + `use-kept-focus.browser.test.tsx`)       | Focus kept on the list when its row goes                                                                                                                                                                                                                                                       |
| `components/layout/AreaHeader.tsx`                                       | `CompactHeader` writes `--compact-header-bottom`                                                                                                                                                                                                                                               |
| `styles/globals.css`                                                     | `scroll-padding-block` on `<html>`, `--aisle-label-h`, `li[data-new]` margin                                                                                                                                                                                                                   |
| `lib/whats-new.ts`                                                       | A note: "Lists are shorter: aisles are slim labels that stay at the top as you scroll, and ticked things gather In cart." (CODING_STANDARDS, What's new)                                                                                                                                       |
| `e2e/screenshots.ts`, `e2e/scenes.ts`                                    | `shot(name, { viewport: true })` for a phone-height shot where sticky things stay put                                                                                                                                                                                                          |
| `e2e/scenes/aisle-scroll.ts`, `housemate-ticks.ts`, `long-list.ts` (new) | Pinned label right- and left-handed; a housemate's tick held then folded; a 42-item list                                                                                                                                                                                                       |
| `e2e/scenes/shopping-trip.ts`                                            | Comment: aisles leave rather than fold                                                                                                                                                                                                                                                         |
| `docs/features.md`                                                       | Shopping lists: "category cards" and "folds to its header" (the categories paragraph), "the link under its cards" (Aisle order), and the ticked/cart paragraph                                                                                                                                 |
| `apps/web/DESIGN.md`                                                     | `--card` row ("category sections" → "the list card"), the `ShoppingItemRow` entry, a line for aisle labels and In cart, and why Shopping keeps a card where Chores and To-dos use `Group` on the canvas: a supermarket list is walked aisle by aisle, and the card keeps the aisles one object |

### Tests

- Node (`*.test.ts`, written in the prototype): `cardAndCart` (aisles, settling ticks, unticks held in the cart, empty aisles left out, one aisle unlabelled), `cartAnnouncement`, `showsAddedBy`.
- Browser Mode (`*.browser.test.tsx`, to write): `use-kept-focus` (each of the four cases above); the stuck label's top equals the header's bottom at phone and `lg` widths, right- and left-handed, with a simulated safe-area inset.
- Scenes: `aisle-scroll`, `housemate-ticks`, `long-list`, under `--tap-targets` and `--focus-rings` in CI. `pnpm test:e2e` can't run in a cloud session (no Docker); CI covers it.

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

| Measure                                 | Today                          | Prototype                                           | Target        |
| --------------------------------------- | ------------------------------ | --------------------------------------------------- | ------------- |
| Groceries page height                   | 1,744px                        | 1,306px (−25%)                                      | ≤ 1,350px     |
| Items to get above the dock, Groceries  | 7                              | 9                                                   | ≥ 9           |
| 42-item list page height                | 3,112px                        | 2,508px (−19%)                                      | ≤ 2,550px     |
| Items to get above the dock, 42 items   | 9                              | 11                                                  | ≥ 11          |
| Trip with two New items                 | 1,358px                        | 1,121px                                             | ≤ 1,150px     |
| Trip, all ticked                        | 1,541px                        | one screen, Done shopping in its upper middle       | one screen    |
| A housemate's tick moves rows under you | at once (to the card's bottom) | no: held until 2.5s after your last tap, then folds | never at once |
| Late undo of a wrong tick               | 1 tap (row in its card)        | 2 taps (open In cart, untick)                       | ≤ 2 taps      |
| `--tap-targets`, `--focus-rings`        | pass                           | pass, incl. new scenes                              | pass          |

In use: there's no analytics and none is added. After the household that uses the app most has done a week's shops with it, ask whether they lost their place, missed an item, or couldn't find something they ticked; any "where did X go" means the cart or its announcement needs another look. Then a manual pass with VoiceOver (iOS) and TalkBack: tick, wait for the row to settle, and check where focus lands and what's said.

## Prototype

A throwaway prototype of this design was built in the web app for the "after" screenshots. It's saved as [`shopping-list-density/prototype.patch`](shopping-list-density/prototype.patch), not merged: apply it with `git apply` to try it. Every new piece is marked `PROTOTYPE` in its comments. It includes the Node tests above and the three scenes, and passes `pnpm typecheck`, `pnpm lint`, `pnpm test:web shopping`, `--tap-targets` and `--focus-rings`. It doesn't yet delete `CategorySection` or `category-folds`, or add the browser tests, docs and What's new note.

## Appendix: review rounds

Four reviewers, each reading this document, the screenshots and the prototype through one lens: **Product/UX** (one-handed in an aisle), **Visual design** (DESIGN.md, the warm and calm brand), **Accessibility** (screen readers, focus, targets, contrast, motion, left-handed), **Engineering** (architecture, lint, tests, safe shipping).

| Round | Product/UX | Visual design | Accessibility | Engineering |
| ----- | ---------- | ------------- | ------------- | ----------- |
| 1     | 7          | 7             | 7             | 6.5         |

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
