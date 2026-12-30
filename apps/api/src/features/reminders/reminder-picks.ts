import type { PushMessage } from "../../lib/push.ts";
import { dailyReminder, remindsAbout } from "./reminder-summary.ts";

export type ReminderChore = {
  id: string;
  name: string;
  assigneeId: string | null;
  done: boolean;
  dueOn: Temporal.PlainDate | null;
};

export type ReminderTodo = { id: string; name: string; dueOn: Temporal.PlainDate | null };

export function pickDailyReminder(
  person: { id: string; awayToday: boolean },
  today: Temporal.PlainDate,
  chores: readonly ReminderChore[],
  todos: readonly ReminderTodo[],
): PushMessage | null {
  if (person.awayToday) return null;
  const theirs = chores.filter(({ done, assigneeId }) =>
    remindsAbout({ done, assignee: assigneeId === null ? null : { id: assigneeId } }, person.id),
  );
  const reminder = dailyReminder(today, theirs, todos);
  return reminder && { ...reminder, tag: "chore-reminder" };
}
