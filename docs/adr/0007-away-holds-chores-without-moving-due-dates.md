# Away holds chores without moving their due dates

While members are away, the chores that wait for them are held: the API works out the date each one actually comes due as it sends it, and leaves the stored due date as the repeat rule set it. A held chore due by the last day away is sent as due on the first day home (a fixed one on its first fixed day from then). Once a trip is over, the server writes those dates into the chores and deletes the trip, so nothing has to keep remembering finished trips.

## Considered options

- **Move the stored due dates when the trip is set:** simple to read back, but every later change has to be wound back by hand: ending the trip early, moving its dates, a housemate doing a held chore during the trip, or a chore edited in between. Trips are planned weeks ahead, so those changes are the normal case.
- **Write skips into the history for each missed due date:** uses Skip as it is, but a daily chore gains 21 "skipped" lines over three weeks and the history stops saying what people did.
- **A pause switch on each chore:** no new idea for the household to learn, but it means tapping every chore before leaving and again on return, which is the chore the feature exists to remove.

## Consequences

The due date the API sends is no longer always the stored one, so every read of a chore's due date, reminders included, goes through the same rule (one function, shared with the web app like `chore-schedule.ts`). Older installed apps need no change: they see a chore due on the first day home. Mark done, Skip and Put off keep working on the stored date; putting off a held chore moves it to tomorrow, which is still inside the trip, so it stays held. Until a finished trip is written into the chores, the sent date and the stored one differ, which the settling step makes invisible because it writes the date the API was already sending.
