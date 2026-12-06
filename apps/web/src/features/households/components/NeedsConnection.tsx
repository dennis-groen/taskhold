import { OfflineNote } from "@/components/layout/OfflineNote.tsx";
import { PageHeading } from "@/components/layout/PageHeading.tsx";
import { m } from "@/paraglide/messages.js";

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
    <>
      <PageHeading title={title}>{householdName}</PageHeading>
      <OfflineNote className="mt-8">{m.households_needs_connection()}</OfflineNote>
    </>
  );
}
