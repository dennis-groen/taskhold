# Away

Not built yet. This is the agreed design; once built, its rules move into the Chores and Reminders sections of [features.md](../features.md) and this file goes. Terms are in [GLOSSARY.md](../../GLOSSARY.md) (**Away**, **Held**); the main decision is [ADR 0007](../adr/0007-away-holds-chores-without-moving-due-dates.md).

## Problem

When the household goes on holiday, repeating chores keep coming due and pile up as overdue, so someone skips them one by one from the beach or comes home to a page of red.

## Rules

- **A trip covers one or more members.** One member sets it, with a first and last day, and ticks who's going (themselves ticked, everyone else one tap). Any member on it can move the dates or end it early, for everyone on it. It ends by itself after its last day.
- **Several trips can be planned ahead**, but no member is on two at once, and a trip can't start before today. A member who leaves the household drops off its trips; a trip with nobody left is deleted.
- **Which chores are held:** a chore assigned to an away member, even if others are home; and every chore, unassigned ones included, once every member is away. An unassigned chore keeps going while anyone is home.
- **When a held chore comes back:** a chore due by the last day away (overdue ones included) comes back due on the first day home; a fixed one on its first fixed day on or after it. Fixed days missed in between are dropped.
- **History:** being away writes nothing. Anyone at home can still mark a held chore done or skip it, which works as it does today.
- **Reminders:** an away member gets none, to-dos included, until the morning of their first day home.
- **How it shows:** a held chore sits in the group of the day it comes back, with a line "Held until you're back, Sat 3 Jan". Trips are set from an Away row on `/household`, next to Reminders; while one is coming up or under way, `/chores` shows a banner ("You and Sam are away 20 Dec – 3 Jan · Change").
- **Older apps:** the API sends the held due date as the chore's due date, so an app from before this change shows it as due on the first day home and needs nothing new.
- **After a trip:** the server writes the held due dates into the chores and deletes the trip (see the ADR).
