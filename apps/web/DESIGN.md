# Design

taskhold is warm and homey: warm neutrals, one colour per area, crisp wide display type, soft hairlines. Calm everywhere except what's overdue. shadcn (base-nova, Base UI) stays the component layer. New looks come from tokens in `src/styles/globals.css` and new variants on the shadcn components, not from replacing them.

## Color (`src/styles/globals.css`)

The strategy is warm neutrals plus one colour per area: **basil** for Shopping, **cobalt** for Chores, **terracotta** for Meals, **yolk** for Household, and **graphite** for private To-dos (colour means shared; graphite means only you). `HouseholdShell` sets `data-area` (`shop`, `chores`, `meals`, `todos`, `home`) on `<html>`, and `--primary`, `--primary-soft`, `--accent`, and `--ring` all point at the active area's `--area-*` tokens so every button, tick and sheet follows the area, portals included.

| Token                                       | Light                                                               | Dark                              | Use                                                          |
| ------------------------------------------- | ------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------ |
| `--canvas` / `--background`                 | `#f6f5f2`                                                           | `#0d0e10`                         | page ground                                                  |
| `--card`                                    | `#ffffff`                                                           | `#17191c`                         | cards, category sections                                     |
| `--popover` (`--color-sheet`)               | `#ffffff`                                                           | `#1a1c20`                         | sheets, dialogs, menus                                       |
| `--foreground`                              | `#18191c`                                                           | `#f2f2f0`                         | text (never pure black or white)                             |
| `--muted` / `--secondary`                   | `#ecebe5`                                                           | `#24262b`                         | quiet fills, secondary buttons                               |
| `--muted-foreground`                        | `#5c5e64`                                                           | `#a3a6ad`                         | secondary text, AA on canvas and card                        |
| `--border`                                  | `#e2e0da`                                                           | `#26282d`                         | row hairlines, card outlines                                 |
| `--line-strong` / `--input`                 | `#8a8984`                                                           | `#71747b`                         | unticked rings and field outlines (3:1 against canvas)       |
| `--destructive`                             | `#c42b1f`                                                           | `#ff7b6e`                         | overdue, delete                                              |
| `--warn` / `--warn-tint`                    | `#7f5c00` / `#fbf2dc`                                               | `#f0c454` / `#241e10`             | warnings, soft caution fills                                 |
| `--shop-*` (`data-area="shop"`)             | slab/btn `#0b7f4b`, fg `#0a7646`, tint `#e2f0e7`                    | slab `#1f5c41`, fg/tab `#4fd18e`  | Shopping                                                     |
| `--cho-*` (`data-area="chores"`)            | slab/btn `#2f4cf2`, tint `#e7eafd`                                  | slab `#3a4cb0`, fg/tab `#93a3ff`  | Chores                                                       |
| `--meal-*` (`data-area="meals"`)            | slab/btn `#b4462b`, tint `#f7e6de`                                  | slab `#8c4532`, fg/tab `#ff9f82`  | Meals                                                        |
| `--todo-*` (`data-area="todos"`)            | slab `#1e2024`, tint `#e9e8e4`                                      | slab `#303237`, fg/tab `#f2f2f0`  | Private to-dos                                               |
| `--home-*` (`data-area="home"`)             | slab/tab `#ffc21a`, fg `#7f5c00`                                    | slab `#d49a1e`, fg/tab `#f0c454`  | Household                                                    |
| `--dock-bg` / `--dock-field`                | frosted `#fbfaf7`/84%, `#ecebe5`                                    | frosted `#1c1e22`/90%, `#2a2c32`  | bottom dock and its add input                                |
| `--toast-bg` / `--toast-fg` / `--toast-act` | `#1e2024` / `#f2f2f0` / `#a9b6ff`                                   | `#2a2c32` / `#f2f2f0` / `#a9b6ff` | toasts (dark slip above the dock in both themes)             |
| `--member-1..6` + `--member-ink`            | 6 pastel tones (OKLCH L 0.80) + `#18191c`                           | same tones + `#18191c`            | housemates' initials and `MemberMark` (`[data-tone="1..6"]`) |
| `--status-bar`                              | `--area-slab` inside household, `--canvas` elsewhere and on tablets | same                              | `meta[name="theme-color"]` synced via `lib/theme.ts`         |

`test/contrast.test.ts` holds the text pairs above to AA (4.5:1) in both themes. Text on a solid `--destructive` badge is `--destructive-on`: white in light, ink in dark, where the red is pale.

In dark mode, area slabs drop about 30% chroma while brightness moves to text (`--area-fg`), ticks and active tab pills (`--area-tab`). Browser surfaces are themed too: `::selection`, `caret-color`, `scrollbar-color`, and the tap highlight is off.

The scenes on the slabs are drawn only with `--art-paper`, `--art-butter`, `--art-coral`, `--art-leaf`, `--art-sky` and `--art-ink` (softened in dark, as by lamplight), the housemates' `--member-*` tones, and, on Household's yolk, the other areas' slabs.

## Type

- **Archivo Variable** (`@fontsource-variable/archivo/standard.css`, `font-sans`, with a metric-matched `"Archivo Fallback"` `@font-face`) carries the whole interface. `--font-heading` aliases `--font-sans`.
- Normal width for reading and rows; Archivo's wide cut (`font-stretch: 125%`) for titles and big counts:
  - `text-title` utility: `2.5rem` / line-height `1`, weight `820`, `font-stretch: 125%`, `-0.03em`.
  - `text-count` utility: weight `800`, `font-stretch: 125%`, `-0.03em`, `tabular-nums`.
  - `font-wide` utility: `font-stretch: 125%`, `-0.02em`.
  - `.font-heading` (sheet and dialog titles): `font-stretch: 118%`, `-0.025em`.
- Numbers in lists and badges use `tabular-nums`.

## Shape and depth

- `--radius: 0.875rem` (14px), scaled across `--radius-sm` (`0.6×`) through `--radius-4xl` (`2.6×`). Area header slabs are `rounded-b-[28px]` (`rounded-[28px]` from `sm:`, where the slab is a card 16px below the status bar), compact headers `rounded-b-[22px]`, the dock `rounded-[1.75rem]`, dock fields `rounded-[22px]`, sheets `rounded-t-[1.75rem]` (`rounded-l-[1.75rem]` as a side panel), dialogs `rounded-2xl`, chips fully round.
- Depth is restrained: `shadow-card` (a 1px `--border` hairline, plus a soft warm lift in light mode; hairline only in dark), `shadow-raised` (sheets, dialogs), and `--dock-shadow` with `backdrop-blur-[22px]` on the frosted dock.
- Rows sit on cards: the `card-group` utility (`rounded-[20px]`, `--card`, `shadow-card`, clipped) is the one surface for grouped rows: an open list's aisles, the Shopping overview's lists, Chores' and To-dos' sections, Meals' week, starters, and every `Group`. Headings sit outside the card, at `px-1`. A section that clips its overflow for settling (`data-settle-group`) pads itself `-mx-2 -mb-3 px-2 pb-3` so nothing cuts off the card's lift.
- Area slabs are one flat fill (`bg-area`): no gradient, glow or shading, and no shadow on the bars. The colour runs unbroken into the phone's status bar, and the flat scenes stand on it.

## Components

- `Button` (`components/ui/button.tsx`): variants `default`, `soft`, `outline`, `secondary`, `ghost`, `destructive`, **`destructive-ghost`** (quiet red text for taking something away; a confirmation or Undo carries the weight), `link`, and **`chip`** (44px rounded toggle; selected with `aria-pressed`). Sizes: `xs` 24px, `sm` 32px (with an invisible hit area to 44px), `default` 40px, `lg` 44px, `xl` 48px (a sheet's main action), `icon*` (`icon-xl` 48px sits beside a sheet's fields). Use the size scale rather than `h-*` overrides.
- `Checkbox` (`components/ui/checkbox.tsx`): `variant="tick"` (26px round ring in a 44px target for shared shopping items), `variant="done"` (a soft 38px disc in a 44px target with its check kept mounted, for chores: `--area-tint` with an `--area-fg` check when due, `bg-muted` with a `muted-foreground` check when upcoming, and solid `--primary` once done), and `variant="square"` (26px rounded box for private to-dos). All pop their check in (`check-pop`).
- Focus: rings are `ring-ring/80` (3:1 or better in both themes); on a slab, where that is the slab's own colour, `ring-area-on/70`. Edge-to-edge tappable rows use an inset ring (`focus-visible:ring-2` or `ring-3` with `ring-inset`). A container that clips (`overflow-hidden`, a scroller, a `Fold`) gives an outside ring room with padding at least as wide as the ring, taken back with a matching negative margin so nothing moves (`-m-1.5 p-1.5`). `pnpm screenshots --focus-rings` finds a ring that is cut off.
- `AreaHeader` / `CompactHeader` / `Segments` / `Count` / `Meter` (`components/layout/AreaHeader.tsx`): the coloured slab at the top of an overview page that runs under the status bar and folds into a fixed 52px bar once the title scrolls away; `CompactHeader` stays sticky on detail pages (an open shopping list).
- `Scene` / `Piece` / `Shapes` (`components/layout/Scene.tsx`): the picture at the foot of an overview's slab, the app's signature. Each area is a corner of the house, and every picture is **drawn from what's there now**, never stock decoration: Shopping's shelf (`PantryScene`, the last seven things to get leave their places empty), Chores' washing line (`WashingScene`, one piece per chore in its assignee's tone, white for anyone's, solid when late or due today and faint when upcoming), Meals' table (`PlatesScene`, a served plate per planned lunch, a dashed outline for an empty day), To-dos' desk (`DeskScene`, a note per open to-do, coral when late; with nothing left the lamp goes out and a cat sleeps on the desk) and Household's street (`StreetScene`, a lit window per person in their tone). Flat shapes, no outlines or gradients, on a 360 by 84 canvas, written as tables of `Shape`s so they stay small in the precache. `aria-hidden`: the counts above must already say it. One scene per page, and only on an overview; compact headers have none, so an open list keeps its rows.
- `ProgressRing` (`components/layout/AreaHeader.tsx`): a 52px ring on Shopping's list rows that fills as items are ticked, around how many are left; a tinted disc with a check when all are ticked, dashed while the list is empty.
- `HouseholdShell` (`components/layout/HouseholdShell.tsx`): on phones and tablets, `Dock` (`components/layout/Dock.tsx`): a frosted floating dock at the bottom with the area's add control stacked over 5 tabs (Shopping, Chores, Meals, To-dos with a lock icon, Household), each active tab lit with an `area-tab` pill and optional overdue count badge. On wide screens (`lg:`), a 256px left sidebar holds the `Wordmark`, area links with the tabs' icons in their area's `fg` (filled on the page you're on) and counts, shopping lists, and who's signed in (a link to Account), while the add dock floats at the foot of the main column. The first Tab on a page is "Skip to content".
  - **Folding**: scrolling down folds the add field into a + beside the tabs, on every page with one. The + is named after what it adds, and opens the add sheet or focuses the field. In a `short:` window (a phone on its side, or zoomed in a lot) it stays folded until tapped, and the scene is left out.
  - **Typing**: while the add field has focus and the keyboard takes room from the page (Android), the tabs fold away. Not on an iPhone, whose keyboard lies over the page (`lib/keyboard-room.ts`).
  - **Room at the edges**: `--scroll-pad-top` and `--scroll-pad-bottom` (`globals.css`) keep a focused control or a row scrolled to clear of the header and the dock. A page with more stuck to its top sets `--scroll-pad-top` on `:root:has([data-…])`; don't write `scroll-padding` again.
  - **Titles**: every page has a name in `lib/page-title.ts` ("Groceries · Shopping · taskhold"). After moving to another page, focus dropped by the old one goes to the new page's `h1`.
- `TwoColumns` (`components/layout/TwoColumns.tsx`): opt-in use of a desktop's width. Straight under a page's header it widens the page from 680px to 1040px (`--page-max`) at `xl:`, header included, and puts `side` beside `main`. Narrower, or with no `side`, it's one column with `main` first. Pick a column by what a thing is, never by height, so nothing jumps across as rows are ticked. Pages without it keep the 680px column.

  ```tsx
  <AreaHeader title="Chores" />
  <TwoColumns main={<DueNow />} side={upcoming.length > 0 && <Upcoming />} />
  ```

- `JotButton` (`components/JotButton.tsx`): the dock trigger on Chores and To-dos that looks like an input field and opens the add sheet.
- `Sheet` / `SheetContent` / `SheetHeader` / `SheetEyebrow` / `SHEET_BODY` (`components/layout/Sheet.tsx`): shared sheet layout with eyebrow label, close button and safe-area bottom padding. `Sheet` is the root, a drop-in for `Drawer`: from the bottom on phones and tablets, and at `lg:` a 440px panel down the right side with the page beside it dimmed but not blurred (300ms). Use it for every sheet; only `PhotoViewer` stays a `Drawer`. A sheet that leads to a second step stacks it as a nested `Sheet` rendered inside its own content (House info's list of kinds, then the form); the stacked sheet's eyebrow takes `back`, a ‹ in place of the ✕, so closing it returns to the sheet underneath.
- `Group` / `GroupHeading` (`components/layout/Group.tsx`): hairline-divided rows on a `card-group` card, and the heading above them. `GroupHeading` takes a `count` ("3", "1 left"), `tone="alert"` for what's overdue, and an `action` like Clear done, both beside the `h2` rather than in it.
- `SettingRow` / `SettingLink` / `SettingButton` (`components/layout/SettingRow.tsx`): settings rows inside a `Group`. `SettingRow` holds a control (a switch, a time); `SettingLink` opens a page of its own and shows the current value before its chevron ("Notifications On ›"); `SettingButton` does something, in `plain`, `accent` (the area's colour, for offers like Invite someone) or `danger` tone, and can be a `ConfirmDialog` trigger.
- Household page: a hub, not a long form. People (with Invite someone as the last row), then House info's row on its own (what the household knows, before settings about you), then one `SettingLink` per kind of setting, the account, and Leave set apart at the foot. Each setting page (`routes/_household/household/*.tsx`) uses `SettingsPage` (`components/layout/SettingsPage.tsx`): the compact slab with the way back to Household (and, through `right`, one button on the slab, like House info's +), and `GroupNote` for a quiet line under a group. A new setting is a new row and page, never a new block on the hub. Settings rows start with a 40px slot (an icon on an `--area-tint` tile, or a face), so people rows and setting rows share one text column. Danger groups (Leave, Delete account) are a card of their own, set apart with extra space above, as a deliberate signal. Account actions (sign out, sign out of other devices, delete) live on Account, with Delete set apart at the foot.
- `EmptyState` (`components/layout/EmptyState.tsx`): a duotone icon in a `primary-soft` circle above the copy.
- `ConnectionStatus` (`components/ConnectionStatus.tsx`, timing in `lib/connection-row.ts`): while offline, a 40px row in the phone dock above the add field (straight above the tabs on Household; it stays when the add field folds, and folds away while the add field has focus), and a two-line card at the foot of the sidebar on wide screens. It is part of the dock, never over the page: the page's foot, the fade and `--toast-bottom` grow by its 2.875rem. Its icon sits over the add field's +, its words on the placeholder's line: "**Offline** · 3 changes waiting ›". `--warn-tint` with a `--warn` icon for its first 10s offline, then half-strength `--warn-tint` (never the add field's grey, so it can't read as a second field). Back online it takes the area's `--area-tint` ("Back online · sending 3 changes…", then "All synced · 3 changes sent" for 2s) and folds away; "Online · 1 change waiting ›" if they still haven't gone after 15s. It shows only after 2s offline and stays at least 1.5s. Tapping it opens a sheet listing what waits, with "Try now". An `<output>` tells screen readers each change of state once.
- `SharedWithLine` (`components/SharedWithLine.tsx`): overlapping `UserAvatar` faces in the housemates' tones (standalone on a slab with screen-reader text; paired with "Shared with Sam" elsewhere).
- `MemberMark` (`components/MemberMark.tsx`): a small dot in the housemate's `--member-*` tone tucked at the lower left of a tick, with a clock ring while unsynced (hands in `--member-ink`). Without a name it's a plain waiting mark, for a repeating chore that's open again or a to-do; shopping ticks, chore dones and to-do ticks all show it while they wait to sync.
- `PictureChoices` (`components/PictureChoices.tsx`): a choice between a few looks, each a picture of what it does over a radio ring and its name; the one picked has an `area-fg` ring around its picture and an `area-tab` check. Native radio buttons underneath, and the whole tile takes the tap. Pictures (`ThemePicture`, `TickSidePicture`) are drawn with the app's own tokens; the `.light` and `.dark` classes hold one in its theme whatever the page's.
- `ThemePicker` and `TickSidePicker` (`components/`): Appearance's two `PictureChoices`. The second is a per-device choice (`lib/tick-side.ts`) that sets `data-ticks="left"` so the `ticks-left:` variant moves row tick circles to the left thumb.
- `Wordmark` (`components/Wordmark.tsx`): the three-colour stacked house mark (`LogoMark`) plus lowercase "taskhold". The favicon, PWA icons and push badge are drawn from `LogoMark` by `pnpm icons`.
- `PageSkeleton` (`components/PageSkeleton.tsx`): the router's pending component.
- `tick-label` utility: put it on the inline text of a row, with `data-done` when done, and the strike-through draws across the words.
- Shopping categories each have a Phosphor duotone icon (`features/shopping/category-icons.ts`). A plain list (`plain-lists.ts`) has none: one headerless card, and Buy again's past buys sit in one "Bought before" card without an icon. Its ⋯ menu switch is "Show A to Z" (`NoteIcon`) / "Show in aisles" (`TagIcon`, Other's aisle icon).
- `ShoppingItemRow` (`features/shopping/components/ShoppingItemRow.tsx`): tapping the item name or amount opens the edit sheet; the round tick sits on the right under the thumb (or left in left-handed mode). Ticked items show "You" or the housemate's first name beside the tick plus `MemberMark`; every row is one line, and unticked items someone else added carry that housemate's `UserAvatar` (`sm`, shrunk to 20px) after the name (the checkbox's description says "Added by Sam" for screen readers; the edit sheet says it in full).
- `PhotoViewer` (`features/shopping/components/PhotoViewer.tsx`): an item's photo full screen, on `--viewer-bg` (dark in both themes, so the photo is the bright thing), with the item's name and amount under it and a ✕ in a translucent circle; a drawer, so swiping down closes it. On the list, a photo is a 18px bold camera in `muted-foreground` after the name, inside a 44px target that the row's gap absorbs (`-mx-3`). In the edit sheet, `ItemPhotoField` shows "Take photo" (outline, `xl`, `rounded-2xl`) or a 96px rounded thumbnail with Retake (the same) and a quiet Remove photo (ghost, muted). Its Undo is inline in the note under it, since a toast over an open sheet would cover Save.
- `ShopDock`, `BuyAgainChips`, and `BuyAgainSheet` (`features/shopping/components/`): on a list, `ShopDock` provides quick add ("2 milk") with a live aisle preview card, duplicate clash card, an expandable sideways-scrolling row of toggleable `BuyAgainChips` while focused or typing, and a button to open the full `BuyAgainSheet` restock catalog. `BuyAgainChips` also shows on an empty list's launchpad (wrapped onto several lines, with "Add these N") and on the overview; what a chip tap does in all three is `buy-again-chips.ts`'s.

## Toasts

A dark slip just above the dock, as wide as the dock on a phone; on a desktop 26rem, above the add bar and centred on the page column. Every toast goes through `lib/feedback.ts`; lint blocks importing `sonner` anywhere else.

- **When**: only for one of these. Never to confirm what the screen already shows (a tick, a new row, a saved form, an item added from the dock), and not for what housemates do, which arrives on screen by itself.
  1. **Undo** (`offerUndo`): a change that can be taken back: removing, clearing, deleting, adding several items at once from Buy again, marking a chore done, skipping it or putting it off.
  2. **Failure** (`changeFailed`): a change made in the background didn't save. Errors in forms and dialogs stay next to the form.
  3. **Out of sight** (`notify`, `notifyAction`, `inform`): the result isn't on screen: the person was taken somewhere else ("Groceries deleted" from inside the list), it happened on other devices, or a housemate is involved ("Sam is already out shopping").
  4. **What's new** (`notifyAction`, from `components/WhatsNewToast.tsx`): the app moved to a new version with something people can see. Once per device, never for new versions with nothing to tell.
- **One at a time**: a new toast replaces the one on screen. A replaced Undo counts as timed out, so its change is saved.
- **How long**: notices 4s (6s with a second line), Undo and View 6s (8s), failures 8s. `feedback.ts` keeps the time, not Sonner, and pauses it while a finger presses the toast, a mouse is over it, keyboard focus is in it, or the app is in the background. A tap on the toast's text doesn't pause it.
- **Closing**: swipe left, right or down, or wait. No ✕: it would crowd the text and sit beside Undo. Swiping away an Undo is the same as letting it time out.
- **Motion**: it rises 12px out of the dock and fades in (240ms, `--ease-out`), and sinks back when it goes. Swiped, it follows the finger. With reduced motion it only fades.
- Deleting chores waits for the Undo window instead of being sent at once, so Undo keeps their history ([ADR 0001](../../docs/adr/0001-chore-deletes-wait-for-the-undo-window.md)).

## Icons

Phosphor only, imported from `components/icons.ts` (lint blocks direct imports outside `components/ui`). Add a new icon there first. `regular` by default, `bold` for small glyphs (carets, plus, repeat, locks), `duotone` for illustrative spots (empty states, categories), and `fill` for the active tab.

## Motion

- 150–300ms using `--ease-out`, `--ease-out-quint`, `--ease-drawer` (sheets), and `--ease-in-out` (things that move while on screen). Motion only shows a change of state.
- The signature moment is ticking something off: the check pops in (`check-pop`), then the line draws through the words (`tick-label`). The row holds in place for 2.5s (`lib/settling.ts`) on Shopping, Chores and Personal alike, so a slip can be untapped where it is before it folds away to the cart, Done or its next due date.
- A tick made on this device bursts: a ring and six sparks in the area's colour spread from the tick and fade (`tick-burst`, 560ms). It keys off the row's `data-settling="checked"`, so ticks already there or arriving from housemates stay still.
- The last one cheers: ticking off a list's last item, the household's last chore due today or overdue, or your last to-do due, sweeps a flat, hard-edged band of light across the slab once (`cheer` on `AreaHeader` and `CompactHeader`). `lib/cheer.ts` decides when, `lib/use-cheer.ts` counts. It's decoration (`aria-hidden`); the counts on the slab already say it.
- A scene's pieces land one after another as its area opens (`scene-land`, 420ms, 45ms apart; washing swings from its pegs), and once more on a cheer. It's the only motion nobody asked for, so nothing else on a page animates on entry.
- None of these move with reduced motion: they sit in a `prefers-reduced-motion: no-preference` block. `pnpm screenshots` captures with animations finished, so none show in its shots.
- A shopping item that was just added lights up once (`row-fresh`), and `ShopDock` previews which aisle it will land in while typing.
- Everything respects `prefers-reduced-motion`: fades stay so state changes remain visible, but nothing slides, scales or spins, and sheets fade instead of sliding (unlayered rules at the end of `globals.css`).

## Forms

- **A problem with a field** goes under that field, through `useFieldErrors` (`lib/use-field-errors.ts`) and `<FieldError>`: focus moves to the field, the message is read out as it appears, and the field points at it from then on. One problem at a time; typing again clears it, and Save checks afresh. Each input that can be wrong carries a `name`, so focus can find it.
- **A failed action** that isn't about one field (sign-in, a dialog's confirm) is a `role="alert"` line next to the form or dialog, never a toast.
- **Focus when a form opens**, in a sheet or in place of a pencil, comes from `formFocusTarget` (`lib/form-focus.ts`): a form for typing (adding, renaming) opens on its first field; a form for changing something opens on the form itself on a phone, so the keyboard doesn't cover what you came to change with a tap, and on its first field with a keyboard or mouse. The form gets `tabIndex={-1}`.

## Touch and mobile

- Hover styles are mouse-only (Tailwind v4's `hover:` checks `(hover: hover)`), so tappable controls also have `active:` feedback and buttons scale slightly on press.
- Inputs are at least 16px on phones (`text-base md:text-sm` or `text-[1.0625rem]`), so iOS doesn't zoom in on focus.
- Controls get `touch-action: manipulation`; buttons, checkboxes, switches and nav links can't be text-selected by a long press. Content text stays selectable.
- `overscroll-behavior: none` on the page; sheets keep their own bounce (`overscroll-behavior: contain`).
- Appearance is Light, Dark or Auto (follow the device, the default, in `components/ThemePicker.tsx` / `components/ThemeProvider.tsx`). The status bar color (`meta[name="theme-color"]`) follows `--status-bar` (`lib/theme.ts`).
- Left-handed layout (`lib/tick-side.ts`) flips row tick placement to the left edge on that device (`ticks-left:` variant).
- The viewport uses `viewport-fit=cover` and `interactive-widget=resizes-content`, so safe-area insets work and the on-screen keyboard shrinks the layout instead of covering a sheet's main button.
- A tab stays lit on pages that belong to it (`alsoOn` in `HouseholdShell.tsx`, e.g. `/invite` under Household).
