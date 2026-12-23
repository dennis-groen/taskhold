import { OfflineNote } from "@/components/layout/OfflineNote.tsx";
import { SettingsPage } from "@/components/layout/SettingsPage.tsx";

/**
 * In place of a household page that needs the server (members' roles, the invite code)
 * while the app is open from the copy on the device
 */
export function NeedsConnection({
  title,
  householdName,
}: {
  title: string;
  householdName: string;
}) {
  return (
    <SettingsPage title={title}>
      <p className="px-1 pt-3 break-words text-muted-foreground">{householdName}</p>
      <OfflineNote className="mt-5">
        You're offline. This page comes back as soon as you're connected. Your lists, chores and
        to-dos work in the meantime.
      </OfflineNote>
    </SettingsPage>
  );
}
