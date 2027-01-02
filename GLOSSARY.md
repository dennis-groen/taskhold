# taskhold

A phone-first app for people who share a household: shared shopping lists, chores with reminders, and private to-dos.

## Language

**Area**:
A part of the app whose data is fetched, refreshed and kept on the device as a whole: shopping, chores, to-dos, House info or meals.
_Avoid_: topic, section, module

**Change**:
Something a person does to the data in an area (ticking an item, adding a chore, marking a chore done, skipping it) that shows straight away and reaches the server once there's a connection, even if the app is closed in between.
_Avoid_: mutation, action, optimistic update

**Undo**:
Taking back a change you just made, offered for a few seconds after it. Whatever comes back returns exactly as it was, history included.
_Avoid_: revert, restore, cancel

**Member**:
Someone in a household. Only its members see or change its shopping lists, chores and House info, and someone stops being one the moment they leave or are removed.
_Avoid_: user, housemate

**Demo**:
A household a visitor gets without signing in, with made-up housemates, deleted after a day. Sealed: nobody joins it and its visitor can't leave it.
_Avoid_: sandbox, guest mode

**New version**:
A newer build of the app that a device has downloaded and switches to without asking. Most new versions change nothing a person can see.
_Avoid_: update, release, upgrade

**What's new**:
A short note about a change people can see, written by hand and shown once on each device after it switches to the new version that has it. Only changes worth telling people about get one.
_Avoid_: changelog, release notes, announcement

### Today

**Today**:
The page taskhold opens on: what one member has to do now (their chores, chores for anyone, their to-dos) and what's going on at home. It shows the areas' data and has none of its own.
_Avoid_: dashboard, home, overview, feed

**Task**:
A chore or a to-do, where it doesn't matter which: what Today lists and counts. Never said in the app, and never for only one of the two.
_Avoid_: thing, item

### Shopping

**Item**:
One thing to buy on a shopping list, with an amount if someone gave one. It's always either waiting or ticked.
_Avoid_: row, product

**Waiting**:
An item still to be bought.
_Avoid_: open, unchecked, pending

**Ticked**:
An item someone has put in the cart. The list remembers who ticked it.
_Avoid_: checked, bought, done

**In cart**:
Where a list's ticked items go once they've settled: a card below what's still to get, with Clear or Done shopping in it.
_Avoid_: done section, completed

**Aisle**:
A section of the supermarket that a list sorts its items into, from Produce to Personal care, with Other for what the app doesn't recognise. An item's name decides its aisle unless the household moved it there.
_Avoid_: category, section

**Plain list**:
A shopping list shown as one card, A to Z, without aisles: a DIY list, presents, a chemist's run. The app makes a list plain when too few of its items are food, and anyone can say otherwise from the list's ⋯ menu ("Show in aisles").
_Avoid_: simple list, unsorted list, list type

**Photo**:
A picture on an item, one at most, for what a name can't say: the right outlet cover, the bulb's fitting. Everyone in the household sees it, and the phone keeps the photos of every list it has so they show in a shop without signal.
_Avoid_: image, picture, attachment

**Buy again**:
What the household has bought before, offered for putting back on a list.
_Avoid_: restock, history, suggestions

**Running low**:
A Buy again item whose usual gap between buys has passed, so it's probably needed again.
_Avoid_: due (that's a chore's word)

**Trip**:
Going to the shop for one shopping list, by one or more members at once. A member starts it or joins the one that's running, and can leave it without ending it for the others. A list has at most one running.
_Avoid_: shopping session, run; time away is **Away**, never a trip

**Stay**:
One member's time on a **Trip**, from starting or joining it until they leave it. Joining again is a new one.
_Avoid_: leg, session

**Last seen**:
Where a member on a trip last ticked something, for the others on it: the aisle, or the item when there's no aisle to name, and how long ago. It comes from their ticks, never from the phone's location.
_Avoid_: location, position, whereabouts

**Visit**:
The time a shopping list is open, from opening it until leaving it. While it lasts, the app remembers what was added or put back on the list, so a second tap on the same thing takes it back, and whether the question about something that's already on the list is up, in the dock's card or the add sheet.
_Avoid_: session

### Chores

**Chore**:
Work a household shares, done once or again and again on a repeat rule.
_Avoid_: task

**Repeat rule**:
How a repeating chore or to-do comes back. It's either rolling or fixed.
_Avoid_: interval, recurrence, schedule

**Rolling**:
A repeat rule counted from the day the chore or to-do was last done: every so many days or weeks after it.
_Avoid_: relative, floating

**Fixed**:
A repeat rule tied to the calendar: on set weekdays every week or every few weeks, or every month or every few months, on a day of the month (which can be its last) or on a monthly weekday. Missed days don't pile up.
_Avoid_: absolute, scheduled

**Monthly weekday**:
One weekday counted within its month: the first, second, third, fourth or last ("first Monday", "last Friday"). Every month has exactly one of each.
_Avoid_: nth weekday, ordinal

**Fixed day**:
A day a fixed chore or to-do falls on.
_Avoid_: occurrence, slot

**Due date**:
The calendar day a chore or to-do should be done by. A repeating one always has one; a one-off one may not.

**Mark done**:
Recording that someone did a chore today. A rolling chore's due date moves one repeat on from today; a fixed chore's moves to its first fixed day after its due date, or after today when it's late, so doing it early counts for the day it was due; a one-off chore is done for good.
_Avoid_: complete, tick off

**Skip**:
Letting a repeating chore or to-do pass this time: its due date moves one repeat on (a fixed one's to its next fixed day), and it doesn't count as done. A chore's skip goes in its history.
_Avoid_: completion

**Put off**:
Moving a due chore or to-do to tomorrow. Only the due date changes; nothing goes in a chore's history. A fixed one put off leaves its fixed day until it's next done or skipped.
_Avoid_: postpone, snooze

**Away**:
A stretch of days, with a set first and last day, when one or more members aren't home. One member sets it for everyone going, and any of them can move it or end it early, for themselves alone or for everyone. It ends by itself. An away member gets no reminders until their first day home. In the code one stretch is a trip (`away_trip`), which has nothing to do with going shopping.
_Avoid_: holiday, vacation, pause, snooze

**Held**:
A chore that doesn't come due while the people it waits for are away: one assigned to an away member, or any chore once every member is away. A held chore due by the last day away comes back due on the first day home, a fixed one on its first fixed day from then. Nothing goes in its history. Anyone at home can still do it.
_Avoid_: paused, frozen, suspended

**Last done**:
The day a repeating to-do was last ticked off. With its latest tick or skip, kept so that it can be undone, it's all a to-do remembers; only chores have a history.
_Avoid_: history, streak

**History**:
The times a chore was marked done or skipped, newest first. Undo takes back the newest. A chore that stops repeating starts over with an empty history.
_Avoid_: completions

### To-dos

**To-do**:
Something one person means to do, done once or again and again on a repeat rule. Only they can see it, and it stays theirs when they leave a household.
_Avoid_: task, private chore, personal chore

### House info

**House info**:
The practical facts a household needs to know, kept together: its Wi-Fi, door and alarm codes, who to call, and how things in the home work. Every member sees and changes all of it.
_Avoid_: house notes, wiki, vault

**Entry**:
One fact in House info, of one kind: a Wi-Fi network, a code, a contact or a note.
_Avoid_: item (that's shopping's word), card, secret, note (that's one kind)

**Sensitive**:
A line in an entry that shows as dots until its eye is tapped, and hides again when the app goes to the background, so it isn't read over a shoulder. It hides the line from view, not from other members, and is stored like any other line (every entry is encrypted alike).
_Avoid_: secret, private, locked

### Meals

**Meal**:
A dish the household eats: its name, and optionally its ingredients and a note or link. A household has one meal per name, case and accents aside. It's kept once and planned as often as the household likes, so changing its ingredients changes them for every day it's planned.
_Avoid_: recipe, dish

**Planned meal**:
A meal put on a day's lunch in the week, optionally with a cook. Each day has at most one. Once its day has passed it counts as cooked; nobody ticks it off.
_Avoid_: slot, entry, plan

**Cook**:
The member who makes a planned meal, if anyone is named. When they leave or are removed, their planned meals have no cook, even if they join again.
_Avoid_: chef, assignee

**Send to list**:
Putting the ingredients of a planned meal, or of a week's lunches still to come, on a shopping list, read the way quick add reads them. The same ingredient on several lines becomes one item with the amounts added up. An ingredient already waiting on the list is skipped and its amount left as it is; one that's ticked is unticked.
_Avoid_: export, sync

**Cook again**:
Meals the household has cooked in the last year, offered for planning on a day. Meals cooked lately or already planned this week rest for a while.
_Avoid_: favourites, history, suggestions

**Forget**:
Taking a meal out of Cook again. The meal and the days it was planned stay; planning it again brings it back.
_Avoid_: delete, remove, archive

**Week**:
Monday to Sunday, the span the meals area shows at once.
_Avoid_: strip, sprint

**Ingredient**:
One line of a meal's ingredients, written the way it would go on a shopping list ("2 onions", "feta").
_Avoid_: component
