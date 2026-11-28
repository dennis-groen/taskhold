# Fixed repeats are anchored to the calendar

A fixed chore ("every other Tuesday", "monthly on the 1st") keeps an anchor date: the first fixed day picked when the rule was set. "Every N weeks" counts from that anchor, so putting it off, doing it late or skipping never shifts which weeks it falls in. Marking done or skipping moves the due date to the first fixed day after the later of its due date and today. Doing it early therefore counts for the day it was due, and fixed days missed while it was overdue are dropped rather than piling up. Rolling chores are unchanged: they still count from the day they were done.

## Considered options

- **Count from the last fixed day it was due:** needs no anchor, but a put-off or a skip that crosses a week boundary can move a fortnightly chore onto the wrong fortnight, out of step with the bin lorry it exists for.
- **Count only from today:** done Sunday for a Monday chore would make it due again the next morning, so people who do the work early are punished for it.
- **Keep every missed fixed day as overdue:** honest, but a household back from holiday faces a pile of overdue bins, which the rolling rule was designed to avoid.

## Consequences

Changing the anchor means re-picking the first fixed day in the form, which resets the rhythm. Put off can still move a fixed chore off its fixed day for a while; the next done or skip puts it back on the pattern. Older copies of the app see a fixed chore as a plain repeating one and briefly show a rolling due date after Mark done, until the refetch replaces it with the server's.
