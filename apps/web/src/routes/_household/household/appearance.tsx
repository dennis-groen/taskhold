import { createFileRoute } from "@tanstack/react-router";

import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { GroupNote, SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { TickSidePicker } from "@/components/TickSidePicker.tsx";
import { ThemePicker } from "@/components/ThemePicker.tsx";

export const Route = createFileRoute("/_household/household/appearance")({
  component: AppearanceRoute,
});

function AppearanceRoute() {
  return (
    <SettingsPage title="Appearance">
      <GroupHeading className="pt-2">Theme</GroupHeading>
      <Group className="p-3 pb-3.5">
        <ThemePicker />
      </Group>
      <GroupNote>Auto follows your device's light or dark setting.</GroupNote>

      <GroupHeading>Layout</GroupHeading>
      <Group className="p-3 pb-3.5">
        <TickSidePicker />
      </Group>
      <GroupNote>
        Puts the round buttons under the thumb you tap with. Theme and layout are saved on this
        device only.
      </GroupNote>
    </SettingsPage>
  );
}
