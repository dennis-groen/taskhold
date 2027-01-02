# Proposal: a Today page

Status: all three [steps](#steps) are built on this branch, except their checks on a real iPhone ([Tests](#tests)). Areas: a new page that composes Shopping, Chores, Meals, To-dos, Away and Household. Web and core only: no API, stored data or `defineChange` change, so installed apps and changes waiting on phones aren't affected.

## The problem

taskhold opens on Shopping. To learn what today asks of you, you visit Chores (and switch to Mine), then To-dos, then Meals, and nothing says who's out shopping unless you're on that list. The five tabs answer "what's in this area"; no page answers "what do I have to do now, and what's going on at home". The dock's five tabs are full, so a page for that needs one of their places.

## Goals

1. One look answers: what's late, what's due today, what's for lunch, who's out or away.
2. Ticking something off works right there, and is as easy to take back as on its own page.
3. Calm on a full day, and rewarding on an empty one.
4. A new household sees what to do first instead of four empty pages.
5. Nothing gets harder: 44px targets, WCAG AA in both themes, reduced motion, screen readers, keyboard, large text and left-handed mode.

Non-goals: a calendar, a feed of what housemates did, widgets to arrange, AI suggestions, and changes to what Chores, To-dos, Meals or Shopping do.

## Decisions

Two choices change how the app is moved around in. Both are assumed by the design and can be turned back without redoing the page:

1. **Today takes Meals' tab, and Household's becomes your picture.** The dock keeps five tabs: Today, Shopping, Chores, To-dos, Household. Meals opens from Today, by the lunch line and by a row that's always there. On wide screens the sidebar links to all six. The mockups below still show the first choice, Household behind your picture at the top of Today; [ADR 0013](../adr/0013-today-and-household-have-tabs-and-meals-opens-from-today.md) says why it changed.
2. **The app opens on Today**, except while you're on a shopping trip: then it opens on the list you're shopping from.

## The design

![A normal Friday](today-page/mockup-busy-full.light.png)

More mockups: [dark](today-page/mockup-busy-full.dark.png) · [all done](today-page/mockup-busy-finished.light.png) · [a full Monday](today-page/mockup-full-firstscreen.light.png) · [the first day](today-page/mockup-first-firstscreen.light.png).

### The slab

- Household's yellow. Title "Today", then the date and the counts: "2 overdue", "2 today". With nothing left it says **All done** if something was done today, else **Nothing due**.
- **The picture is the day.** A washing piece for each chore left (four at most, fewer when the house needs the room for more people; a band of your colour on yours), a letter in the mailbox for each to-do (three at most), its red flag up while a to-do is late, and a window for each person (five at most), dark while they're out shopping or away. With nothing left: a sleeping cat, and smoke from the chimney. It's decoration, hidden from screen readers; everything it shows is also in words.

### Now

Lines on the canvas under the slab, usually one to three, each one tap to the page it's about. The words for trips and time away are the ones Shopping and Chores already use.

| Line                                                                          | When                                                                                                                                          |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Veggie curry** / Lunch · Sam's cooking. Yours: **You cook lunch** / Lasagne | Today's planned lunch, until 14:00. After that tomorrow's: **Pumpkin soup** / Lunch tomorrow · …, **You cook lunch tomorrow** / Pumpkin soup  |
| **No lunch planned** / Plan it                                                | Before 14:00, nothing is planned today, and the household did plan a lunch in the last two weeks. Someone who doesn't use Meals never sees it |
| **Noor is out shopping** / Add to Groceries                                   | A housemate is on a trip. Your own: **You're out shopping** / Groceries                                                                       |
| **Sam is away** / Back Sat 9 Jan                                              | Above the tasks on the first and last day of the trip, under them on the days between, when it's no longer news                               |

### What's due

- Two cards, **Overdue** and **Due today**, each with a count. They hold your chores, chores for anyone once they're due (what Mine shows on Chores), and your private to-dos. Someone else's chores aren't here. Chores held while people are away aren't either.
- A row is the name, then "2 days late" in red if it's late, then **Your chore**, **Anyone's chore**, **Chore** (when you live alone) or a lock and **Private to-do**, and a note icon if it has notes. The name opens the same sheet as on its own page.
- **Ring for a chore, box for a to-do.** What others see and what only you see never look the same.
- Oldest first; on the same day, chores before to-dos.
- **Ticking** holds the row where it is for 2.5 seconds, as everywhere. A press, a scroll or the Tab key restarts that wait, so nothing moves under a reaching thumb or a slow tabber; on a shopping list, which shares the wait, the Tab key now does so too. Then it folds into Done today. The counts change at once.
- **Done today** is one quiet folded row with a count. Open, it lists what you did today, and today's ticks by others on chores you'd see here ("Done by Noor"). Repeating ones say "Next due Fri 8 Jan". Unticking there takes it back.
- **Coming up** shows only with nothing late or due: up to three of the next week's that are yours, with grey ticks. It ignores taps for its first 600ms, so a double tap on the last row can't tick what takes its place. Ticking ahead works as it does on the area's page.

### Lists and Meals

- **Lists**: four at most, with "14 to get" each, then "All 6 lists". A list with nothing to get says so.
- **Meals**: one row, "4 of 7 lunches planned this week", or "Plan this week's lunches".

### The first day

A new household sees **Start here**: Make a shopping list, Add your first chore, Invite the people you live with. Each goes once it's done. The card goes once two are, so a household that skips one (someone living alone, say) isn't asked forever.

### The dock

- Tabs: Today, Shopping, Chores, To-dos, Household. Today's badge counts what's late for you, to-dos included. The badge on Chores goes: it counted everyone's late chores, and one red number is enough.
- The add field says "Add an item, chore or to-do", and "Add something" on a screen narrow for its text.

### The add sheet (step 2)

[Item](today-page/mockup-adding-item.light.png) · [already on the list](today-page/mockup-adding-item-twice.light.png) · [chore](today-page/mockup-adding-chore.light.png) · [to-do](today-page/mockup-adding-todo.light.png)

- One form for all three: the field on top, its details under it, then the kinds (Item, Chore, To-do, each with its area's icon), then a line on who will see it and the Add button. It opens on Item from Today, on Chore from Chores and on To-do from To-dos, and keeps one height whichever kind is picked, so nothing jumps. Only the details scroll when there's little room, so the button stays in reach.
- **Item follows the Shopping dock's rules**, from the same modules (`list-entry.ts`, `dock-typing.ts`, `several-items.ts`): it reads "2 milk", says what's on the list already while you type, and never adds a second row by accident. A duplicate offers "Make it 7" and "Add a new row"; a ticked item offers "Untick it". Undo is in the line, not in a toast that would cover the button. After an add the sheet stays for the next one.
- **The line says what will happen, then what did**: "Adds milk · 2" or "Adds 3: milk, bread, eggs · 6" while you type, then "milk · 2 added". Several at once name every amount that stays as it was: "2 items added, Onions still 3". Undo that comes too late says "Someone changed it since".
- **The chips** are Buy again, follow what you type, and take its amount; the one you tap takes the typed words' place. Until something has been bought they're a few common items.
- **No list yet:** the first item makes one called Groceries, and taking that item back removes it again if it's empty.
- Chore and To-do default to due today when opened from Today; a chore does from Chores too. A new chore or to-do that won't show on the page you're on (a later date, someone else's, one that waits while people are away) says where it went: "Added to Chores · Open".
- Repeat and Notes sit side by side, in this sheet and when changing a chore, until it repeats.
- Tapping outside keeps what you typed and chose, the words of a question you didn't answer included, and the dock's field shows it ("milk, Not added yet", or "New chore" when only its details were set). ✕ drops it. Kept until another day, a date that has passed moves to today, or to the next of its set days; one you picked in the past stays.
- The sheet on Chores and To-dos becomes this one, so adding looks the same everywhere.

### Large text, small screens, hands

- On a screen narrow for its text (under 19rem, as a phone at 130%) the picture goes and the tasks come before the Now lines.
- With ticks on the left (Appearance) every tick on Today is on the left.
- Short windows hide the picture, as the other areas do.
- From 1280px wide, the page uses two columns: Now and what's due at the left; lists and Meals at the right.

### Screen readers and keyboard

- After a fold, focus goes from the row that left to the next open row, else the one before it, else Done today.
- A status line says what changed: "Water the plants done. 1 overdue, 2 today left." / "All done."

## How it's built

- **Core:** `packages/core/src/features/today/`. Core features can't import each other, so its modules take the fields they need, not `Chore` or `Todo`, and a real one fits. `today-board.ts` turns chores and to-dos into the page's groups, counts and words; `today-now.ts` decides the Now lines; `today-start.ts` the starters and where the app opens; `add-thing.ts` and `add-draft.ts` the add sheet's words and what it keeps. Plain functions, tested without a browser.
- **Web:** `features/today/components/` draws it. `routes/_household/today.tsx` composes the areas: it reads their hooks, hands Today plain data and callbacks, and renders the chore and to-do sheets. Ticks run the areas' own commands, so offline, undo and reminders behave as they do there.
- **Loading:** the household's loader already gets every area in the background; Today waits for chores and to-dos and shows the rest as it arrives.

## Steps

1. **The Today page**: the page with everything under [The design](#the-design) except the add sheet; the tab, badge and opening on Today; docs and What's new. The dock's field opens today's Chore and To-do sheet. Useful on its own.
2. **The add sheet**: Item in it, the new layout, kept drafts, and "Add to Groceries" opening the list with its field focused.
3. **One look for ticks**: the ring and box on Chores and To-dos too, where a chore's tick was a tinted disc.

## Tests

- Core unit tests: what's on the page and what isn't (someone else's chore, a held one, a done one from yesterday), order, words, counts, each Now line with its hours and days, each starter, and where the app opens.
- Browser tests for DOM wiring only: ticking folds into Done today and moves focus, the status line speaks.
- Scenes (`e2e/scenes/today.ts`): a normal day, just ticked, all done. `pnpm screenshots --tap-targets` and `--focus-rings` cover the page.
- **By hand, before release:** on an iPhone with VoiceOver, whether swiping between rows restarts the 2.5 second wait; in step 2, where the keyboard leaves the sheet.

## How the design was reached

Ten rounds of a clickable mockup, nine of them scored by three reviewing agents (UI, UX, accessibility). The last scores were 9.0, 8.8 and 8.9 out of 10. Every reviewer called the Today page itself ready; what was left was in the add sheet's Item flow. Round 10 answered those findings and was not reviewed again, which is one more reason the sheet is its own step.
