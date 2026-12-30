// Who gets a daily reminder, and what it lists: everything the push says is decided here, over what
// the service has already read, so each rule can be tested with plain values. Someone away today
// gets none. Their chores are the household's ones assigned to them or to nobody, and their to-dos
// are their own, in a household or not; of those, the ones due or overdue on the person's own date
// are listed. Nothing due means nothing to send.
//
// The service picks who is due at this minute in their time zone, reads chores as they're shown
// (held by time away, docs/adr/0007), and sends what this returns. It never reads the clock.
import type { PushMessage } from "../../lib/push.ts";
import { dailyReminder, remindsAbout } from "./reminder-summary.ts";

/** A chore of the person's household, with its due date as it's shown (held already) */
export type ReminderChore = {
  id: string;
  name: string;
  assigneeId: string | null;
  done: boolean;
  dueOn: Temporal.PlainDate | null;
};

/** One of the person's own to-dos still to do */
export type ReminderTodo = { id: string; name: string; dueOn: Temporal.PlainDate | null };

/**
 * The daily reminder `person` gets on `today`, their own date, or null when there's nothing to
 * send: they're away, or nothing of theirs is due.
 */
export function pickDailyReminder(
  person: { id: string; awayToday: boolean },
  today: Temporal.PlainDate,
  chores: readonly ReminderChore[],
  todos: readonly ReminderTodo[],
): PushMessage | null {
  // Away means leave me alone: nothing until their first day home (GLOSSARY.md: Away)
  if (person.awayToday) return null;
  const theirs = chores.filter(({ done, assigneeId }) =>
    remindsAbout({ done, assignee: assigneeId === null ? null : { id: assigneeId } }, person.id),
  );
  const reminder = dailyReminder(today, theirs, todos);
  return reminder && { ...reminder, tag: "chore-reminder" };
}
