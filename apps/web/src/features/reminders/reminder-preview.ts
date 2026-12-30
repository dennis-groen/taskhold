import { dailyReminder, remindsAbout, type DueThing } from "@taskhold/api/reminder-summary";

export type ReminderPreview = { title: string; body: string };

type Due = { name: string; done: boolean; dueOn: string | null };

export function reminderPreview(
  today: string,
  viewerId: string,
  chores: readonly (Due & { assignee: { id: string } | null })[],
  todos: readonly Due[],
): ReminderPreview | null {
  return dailyReminder(
    Temporal.PlainDate.from(today),
    chores.filter((chore) => remindsAbout(chore, viewerId)).map(dueThing),
    todos.filter((todo) => !todo.done).map(dueThing),
  );
}

function dueThing({ name, dueOn }: Due): DueThing {
  return { name, dueOn: dueOn === null ? null : Temporal.PlainDate.from(dueOn) };
}
