import { useState } from "react";

import { ArrowsClockwiseIcon } from "@/components/icons.ts";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { GroupNote, SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { shortDate } from "@/lib/dates.ts";
import { cn } from "cn";
import {
  BUILT_AT,
  checkForNewVersion,
  takeSwitchByHand,
  type NewVersionCheck,
} from "@/lib/new-version.ts";
import { WHATS_NEW } from "@/lib/whats-new.ts";

/** Where checking by hand has got: under way, its answer, or how the switch it started went */
type CheckState = NewVersionCheck | "checking" | "downloading" | "switched" | "same";

const UNDER_WAY: ReadonlySet<CheckState> = new Set(["checking", "downloading", "switching"]);

/** "Checking…" stays up at least this long, so a quick answer doesn't look like nothing happened */
const SHORTEST_CHECK = Temporal.Duration.from({ milliseconds: 800 });

/**
 * What's new: every entry, newest first, and a way to check for a new version by hand instead of
 * waiting for the app to find it
 */
export function WhatsNewPage() {
  // A switch by hand reloads onto this page: start by saying whether the new version came
  const [check, setCheck] = useState<CheckState | null>(takeSwitchByHand);
  // How much of the new version has downloaded, while it does, if that can be told
  const [downloaded, setDownloaded] = useState<number | null>(null);
  const runCheck = async () => {
    setCheck("checking");
    setDownloaded(null);
    const [found] = await Promise.all([
      checkForNewVersion((percent) => {
        setCheck("downloading");
        setDownloaded(percent);
      }),
      new Promise((resolve) => setTimeout(resolve, SHORTEST_CHECK.total("milliseconds"))),
    ]);
    setCheck(found);
  };
  const underWay = check !== null && UNDER_WAY.has(check);

  return (
    <SettingsPage title="What's new">
      <Group>
        <SettingButton
          icon={ArrowsClockwiseIcon}
          title="Check for a new version"
          sub={checkLine(check, downloaded)}
          liveSub
          aria-busy={underWay}
          disabled={underWay}
          iconClassName={cn(
            underWay && "animate-spin [animation-duration:1.2s] motion-reduce:animate-none",
          )}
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

/** The check row's second line: how checking by hand is going, or which version this is */
function checkLine(check: CheckState | null, downloaded: number | null): string | undefined {
  const built = builtTime();
  switch (check) {
    case null:
      return built && `This version: ${built}`;
    case "checking":
      return "Checking…";
    case "downloading":
      return downloaded === null
        ? "Found one. Downloading it…"
        : `Found one. Downloading it… ${downloaded}%`;
    case "switching":
      return "Switching to it now…";
    case "latest":
      return built ? `You have the newest version, from ${built}.` : "You have the newest version.";
    case "failed":
      return "Couldn't reach taskhold. Try again when you're online.";
    case "switched":
      return built ? `Switched to the new version, from ${built}.` : "Switched to the new version.";
    case "same":
      return "The new version didn't start yet. Close taskhold and open it again.";
  }
}

/** When this version was built, "Thu 3 Dec, 14:55", so a developer can tell whether a deploy has arrived */
function builtTime(): string | undefined {
  if (!BUILT_AT) return undefined;
  const built = Temporal.Instant.from(BUILT_AT).toZonedDateTimeISO(Temporal.Now.timeZoneId());
  return `${shortDate(built.toPlainDate().toString())}, ${built.toPlainTime().toString({ smallestUnit: "minute" })}`;
}
