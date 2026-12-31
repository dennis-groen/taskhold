import type { ReactNode } from "react";

import { BellSlashIcon, BroomIcon } from "@/components/icons.ts";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { SettingLink, SettingRow } from "@/components/layout/SettingRow.tsx";

import { InstallSteps } from "./InstallSteps.tsx";
import type { ReminderPreview } from "@taskhold/core/features/reminders/reminder-preview.ts";

export function NoReminders({
  why,
  preview,
}: {
  why: "not-set-up" | "browser";
  preview: ReminderPreview | null;
}) {
  return (
    <>
      <Group className="mt-2">
        <SettingRow
          icon={BellSlashIcon}
          tone="muted"
          title={why === "browser" ? "Notifications" : "Reminders aren't available here yet"}
          sub={
            why === "browser"
              ? "This browser can't show them. taskhold in Chrome can, and so can Safari once it's on your Home Screen."
              : "What's due today is below, and always on Chores and To-dos."
          }
        />
      </Group>
      <Section title="Due today">
        <SettingLink
          to="/chores"
          icon={BroomIcon}
          title={preview?.title ?? "Nothing due"}
          sub={preview?.body ?? "See what's coming up on Chores"}
        />
      </Section>
      {why === "browser" && (
        <Section title="On an iPhone, in Safari">
          <div className="px-4">
            <InstallSteps />
          </div>
        </Section>
      )}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <GroupHeading>{title}</GroupHeading>
      <Group>{children}</Group>
    </section>
  );
}
