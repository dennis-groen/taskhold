import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { useChoreList } from "@taskhold/core/features/chores/chores.hooks.ts";
import { ChoreReminders } from "@/features/reminders/components/ChoreReminders.tsx";
import {
  reminderPreview,
  type ReminderPreview,
} from "@taskhold/core/features/reminders/reminder-preview.ts";
import { useTodoList } from "@taskhold/core/features/todos/todos.hooks.ts";
import { today } from "@taskhold/core/lib/dates.ts";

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
  return reminderPreview(today(), user.id, chores, todos);
}
