import { createFileRoute } from "@tanstack/react-router";

import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { GroupNote, SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { LeftHandedRow } from "@/components/LeftHandedRow.tsx";
import { ThemeToggle } from "@/components/ThemeToggle.tsx";
import { m } from "@/paraglide/messages.js";

export const Route = createFileRoute("/_household/household/appearance")({
  component: AppearanceRoute,
});

function AppearanceRoute() {
  return (
    <SettingsPage title={m.appearance_title()}>
      <GroupHeading className="pt-2">{m.theme_legend()}</GroupHeading>
      <Group className="py-1.5 pr-4 pl-5 sm:pr-5 sm:pl-6 lg:px-0">
        <ThemeToggle />
      </Group>
      <GroupNote>{m.appearance_auto_note()}</GroupNote>

      <GroupHeading>{m.appearance_layout()}</GroupHeading>
      <Group>
        <LeftHandedRow />
      </Group>
    </SettingsPage>
  );
}
