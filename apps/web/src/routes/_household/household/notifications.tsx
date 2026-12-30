import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { dailyReminder, remindsAbout, type DueThing } from "@taskhold/api/reminder-summary";

import { SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { useChoreList } from "@/features/chores/chores.hooks.ts";
import { ChoreReminders } from "@/features/reminders/components/ChoreReminders.tsx";
import type { ReminderPreview } from "@/features/reminders/components/ReminderSample.tsx";
import { useTodoList } from "@/features/todos/todos.hooks.ts";
import { today } from "@/lib/dates.ts";

const householdRoute = getRouteApi("/_household");

export const Route = createFileRoute("/_household/household/notifications")({
  component: NotificationsRoute,
});

function NotificationsRoute() {
  const preview = useReminderPreview();
  return (
    <SettingsPage title="Notifications">
      <ChoreReminders preview={preview} />
    </SettingsPage>
  );
}

function useReminderPreview(): ReminderPreview | null {
  const { user } = householdRoute.useRouteContext();
  const chores = useChoreList();
  const todos = useTodoList();
  return dailyReminder(
    Temporal.PlainDate.from(today()),
    chores.filter((chore) => remindsAbout(chore, user.id)).map(due),
    todos.filter((todo) => !todo.done).map(due),
  );
}

function due(thing: { name: string; dueOn: string | null }): DueThing {
  return {
    name: thing.name,
    dueOn: thing.dueOn === null ? null : Temporal.PlainDate.from(thing.dueOn),
  };
}
