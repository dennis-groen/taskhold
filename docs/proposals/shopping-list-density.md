# Proposal: a denser shopping list for the aisle

Status: proposal, with a throwaway prototype (see [Prototype](#prototype)). Area: Shopping (`apps/web/src/features/shopping/`). Web only; no API or stored-data change.

## The problem

The list page (`/lists/:listId`) is the screen people use most, and they use it one-handed in a supermarket aisle (PRODUCT.md, "Users"). Today it spends a lot of its height on chrome rather than on things to buy.

Measured on the demo household at phone size (412 × 839 CSS px, `pnpm screenshots`):

|                                                            | Today                                                                   | What it costs                                                        |
| ---------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Groceries, 17 items (14 to get, 3 ticked, 8 aisles)        | **1,744px** page, **2.1 screens**                                       | the aisles alone are ~1,240px                                        |
| Aisle card                                                 | 48px header (28px icon chip, title, "N left") + 12px gap + card padding | ~60px per aisle before its first item; 8 aisles ≈ 480px              |
| Single-item aisle (Pantry, Frozen, Household on Groceries) | 108px for one 48px row                                                  | 55% of the card is header                                            |
| Row                                                        | 48px (`min-h-12`)                                                       | the tap target needs 44px                                            |
| Ticked item                                                | stays crossed out in its aisle (Dairy & Eggs carries 2 ticked rows)     | ticked rows sit between you and the next thing to get                |
| Added-by avatar                                            | on 11 of 14 open rows in a two-person household                         | the most common mark on the page says the least during your own trip |
| Clear / Done shopping                                      | after every card, the Sort link and a 2-line hint                       | the last thing on a long page                                        |

Screenshots: [before, light](shopping-list-density/before-list.light.png) · [before, dark](shopping-list-density/before-list.dark.png) · [trip, before](shopping-list-density/before-trip-new-since-you-left.light.png) · [trip all ticked, before](shopping-list-density/before-trip-all-ticked.light.png).

The aisle grouping itself is right: it's what makes the list walkable. What's too heavy is giving every aisle a whole card, and keeping what's done in the way of what isn't.

## Goals

1. More of the list on screen at once: the same list in noticeably less height, with the first screen showing more items to get.
2. You always know which aisle you're in, even mid-scroll.
3. Things to get come first; what's in the trolley is one row until you need it.
4. Nothing gets harder: 44px tap targets, WCAG AA in both themes, reduced motion, screen readers and left-handed mode all keep working.
5. Calm: the change makes the page quieter, not busier.

Non-goals: changing how items are sorted into aisles, quick add, Buy again, the trip's API, or the list overview.

## The design

### Layout: one card, aisles as sticky labels

All items still to get sit on **one card**. Each aisle starts with a **slim label** (32px) instead of a card header:

- the aisle's duotone icon (16px, `text-area-fg`), its name (13px, weight 750, `font-stretch: 112%`, `text-muted-foreground`), and on the far side how many are left in it (`tabular-nums`);
- a band in the canvas colour (`bg-background`) with a hairline above and below, so the label reads as a gap between aisles — the same rhythm as today's gaps between cards, a third of the height;
- `position: sticky` just under the list's compact header, so while you scroll through Dairy & Eggs, "Dairy & Eggs" stays pinned at the top until Pantry's label pushes it away. The band is opaque, so rows scroll under it cleanly.

A list with nothing recognised keeps one headerless card, as today.

Screenshots: [after, light](shopping-list-density/after-list.light.png) · [after, dark](shopping-list-density/after-list.dark.png) · phone viewport, [top](shopping-list-density/after-phone-top.right.light.png) and [scrolled with Dairy & Eggs pinned](shopping-list-density/after-phone-scrolled.right.light.png) ([dark](shopping-list-density/after-phone-scrolled.right.dark.png)).

### Row anatomy

- Rows go from 48px to **44px** (`min-h-11`): the tick's 44px target is now the row's height, and the name's edit button stretches to fill it.
- Everything else stays: name (17px) then amount, round tick on the thumb side, hairline between rows inset to the text.
- The row's hairline is drawn by `::before`; it gets `pointer-events: none`. At 48px it silently took 1px of the edit button's taps; at 44px that 1px fails the 44px rule (`pnpm screenshots --tap-targets` caught it).

### Ticked items: one "In cart" section

- A tick behaves as today for 2.5s (crossed out in place, untappable-by-accident, `useSettlingItems`), then the row **folds away out of its aisle** into a single **In cart** card below the list. An aisle with nothing left folds away with its label in the same motion (`data-settle-group`, which Chores and To-dos already use).
- In cart is folded by default to one 48px header: basket icon, "In cart", the count and a caret. Tapping opens it (latest tick first) to untick something; each row there looks as a ticked row does today ("You"/"Noor" and `MemberMark`).
- This replaces per-aisle folding (`category-folds.ts`): an aisle no longer needs to fold when it's done, because it's gone.

### Clear and Done shopping

"Clear N ticked" (or on your own trip with everything ticked, "Done shopping") moves **into the In cart card**, under its header, with its hint shortened. Because the aisles shrink and empty as you tick, the button rises up the page as you shop; with everything ticked it sits right under the trip bar ([after, all ticked](shopping-list-density/after-trip-all-ticked.light.png)).

### During your own trip

- Added-by avatars are hidden on your own trip, except on items marked **New** (where who added it is the point). Screen readers still hear "Added by Sam" in the tick's description, and the edit sheet still says it. Housemates watching from home, and you when not on a trip, see the avatars as today (principle 3: shared, but personal).
- "2 new since you left" still brings each New item into view; its scroll margin grows from 7rem to 8.5rem at the top so the item lands clear of the header **and** the pinned aisle label.
- Screen stays on and haptics are unchanged.

### Left-handed mode

Labels follow the ticks: in left-handed mode the label's text starts at 55px, in line with the item names, and the count stays on the far (right) side. Row hairlines already start at 55px. [Scrolled, left-handed](shopping-list-density/after-phone-scrolled.left.light.png) · [dark](shopping-list-density/after-phone-scrolled.left.dark.png).

### Light and dark

No new colours. The label band is `--background` (canvas) on `--card`: light `#f6f5f2` on `#ffffff`, dark `#0d0e10` on `#17191c`, with `--border` hairlines. Label text is `--muted-foreground` on canvas (AA in both themes per DESIGN.md); the icon is `--area-fg`, decorative.

### Motion and reduced motion

The only new motion is reused: settled rows and emptied aisles fold away with `useSettlingItems`' existing 300ms fold (none under reduced motion, where they simply go), In cart opens with `Fold` (no transition under reduced motion). Sticky labels don't animate.

### Screen readers

- Each aisle is a `<section>` labelled by its `<h2>`, which reads "Dairy & Eggs, 2 to get" (the visible count is `aria-hidden`, the words are `sr-only`). Heading navigation still walks the aisles.
- In cart is an `<h2>` holding a disclosure button (`aria-expanded`, `aria-controls`); the folded panel is `inert`.
- Focus: when a ticked row folds away, focus on its checkbox would be lost; the implementation moves it to the next row's tick, or to In cart's button when the aisle was the last (today `CategorySection` does the equivalent for folded cards).

### Tap targets and focus

Every control keeps 44px: ticks 44 × 44, edit buttons 44px tall, In cart's header 48px. Sticky labels aren't controls. `pnpm screenshots --tap-targets` and `--focus-rings` pass on every page and scene with the prototype.

## What changes, by file

| File                                                              | Change                                                                                                            |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `features/shopping/components/ShoppingListPage.tsx`               | One card with `listRef` from `useSettlingItems`; open items per aisle; In cart below; no `useCategoryFolds`       |
| `components/AisleGroup.tsx` (new, replaces `CategorySection.tsx`) | Section with the sticky label, `data-settle-group`                                                                |
| `components/InCart.tsx` (new)                                     | The In cart disclosure with Clear / Done shopping                                                                 |
| `components/ShoppingItemRow.tsx`                                  | 44px rows, `before:pointer-events-none`, `quietAddedBy`                                                           |
| `category-folds.ts`, `.hooks.ts`, `.test.ts`                      | Deleted (folding is replaced by aisles leaving)                                                                   |
| `shopping-items.ts`                                               | `groupItems` stays; a small `aisleSections()` helper moves the page's per-aisle open/cart split there, with tests |
| `styles/globals.css`                                              | `li[data-new]` scroll margin                                                                                      |
| `e2e/scenes/aisle-scroll.ts` (new)                                | Phone-height shots with a label pinned, right- and left-handed                                                    |
| `e2e/scenes/shopping-trip.ts`                                     | Comment update (aisles leave rather than fold)                                                                    |
| `docs/features.md`, `apps/web/DESIGN.md`                          | Shopping lists rules and the `ShoppingItemRow` entry                                                              |

What stays: aisle order and Sort aisles, item sorting (A–Z, ticked latest first), the edit sheet, quick add and Buy again, trip mode, live updates, offline ticks and their `MemberMark`, toasts and Undo.

## Older apps

None. Nothing the API sends or accepts changes, and no `defineChange` changes. An installed older build keeps its card layout until it switches to the new version.

## How we'll know it worked

- **Height**: Groceries' page from 1,744px to ≤ 1,400px (prototype: 1,400px); the aisles from ~1,240px to ≤ 850px. Trip scene with two New items: 1,358px → 1,106px. All ticked: 1,541px → one screen.
- **First screen**: items to get visible above the dock on first load, from 7 to 9 on Groceries (9 is what the prototype shows).
- **Checks**: `--tap-targets` and `--focus-rings` pass; `pnpm check` and `pnpm test shopping` pass.
- **In use**: ask the two demo housemates' real-world counterparts (the household that uses the app most) after one week's shops whether they lost their place or missed an item; watch for "I didn't see it was ticked" or "where did X go" reports. No analytics exist and none are added.

## Prototype

A throwaway prototype of this design was built in the web app to take the "after" screenshots. It's saved as [`shopping-list-density/prototype.patch`](shopping-list-density/prototype.patch) rather than merged; apply it with `git apply` to try it. It doesn't remove `CategorySection` or `category-folds` and has no tests.

## Appendix: review rounds

| Round | Product/UX (one-handed) | Visual design | Accessibility | Engineering |
| ----- | ----------------------- | ------------- | ------------- | ----------- |
