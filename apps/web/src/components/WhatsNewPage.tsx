import { useState } from "react";

import { ArrowsClockwiseIcon } from "@/components/icons.ts";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { GroupNote, SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { shortDate } from "@/lib/dates.ts";
import { BUILT_AT, checkForNewVersion, type NewVersionCheck } from "@/lib/new-version.ts";
import { WHATS_NEW } from "@/lib/whats-new.ts";

const CHECK_RESULT: Record<NewVersionCheck | "checking", string> = {
  checking: "Checking…",
  switching: "Found one. Switching to it now…",
  latest: "You have the newest version.",
  failed: "Couldn't reach taskhold. Try again when you're online.",
};

/**
 * What's new: every entry, newest first, and a way to check for a new version by hand instead of
 * waiting for the app to find it
 */
export function WhatsNewPage() {
  const [check, setCheck] = useState<NewVersionCheck | "checking" | null>(null);
  const runCheck = async () => {
    setCheck("checking");
    setCheck(await checkForNewVersion());
  };

  return (
    <SettingsPage title="What's new">
      <Group>
        <SettingButton
          icon={ArrowsClockwiseIcon}
          title="Check for a new version"
          sub={check ? CHECK_RESULT[check] : builtLine()}
          liveSub
          disabled={check === "checking" || check === "switching"}
          onClick={() => void runCheck()}
        />
      </Group>
      <GroupNote>taskhold moves to a new version by itself while it's in the background.</GroupNote>

      {WHATS_NEW.map((entry) => (
        <section key={entry.id} aria-labelledby={`whats-new-${entry.id}`}>
          <GroupHeading>
            <span id={`whats-new-${entry.id}`}>{entry.title}</span>
          </GroupHeading>
          <p className="px-1 text-sm text-muted-foreground">{shortDate(entry.date)}</p>
          <p className="px-1 pt-1 text-base text-pretty">{entry.body}</p>
        </section>
      ))}
    </SettingsPage>
  );
}

/** "This version: Thu 3 Dec, 14:55", so a developer can tell whether a deploy has arrived */
function builtLine(): string | undefined {
  if (!BUILT_AT) return undefined;
  const built = Temporal.Instant.from(BUILT_AT).toZonedDateTimeISO(Temporal.Now.timeZoneId());
  return `This version: ${shortDate(built.toPlainDate().toString())}, ${built.toPlainTime().toString({ smallestUnit: "minute" })}`;
}
