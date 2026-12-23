import { Link } from "@tanstack/react-router";
import { useEffect, useId, useState, type ReactNode } from "react";

import {
  ArrowsClockwiseIcon,
  BasketIcon,
  BroomIcon,
  CaretDownIcon,
  ForkKnifeIcon,
  HouseIcon,
  ListChecksIcon,
  SparkleIcon,
  type Icon,
} from "@/components/icons.ts";
import { Fold } from "@/components/layout/Fold.tsx";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { SettingButton } from "@/components/layout/SettingRow.tsx";
import { GroupNote, SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { buttonVariants } from "@/components/ui/button";
import { shortDate } from "@/lib/dates.ts";
import { cn } from "cn";
import {
  BUILT_AT,
  checkForNewVersion,
  takeSwitchByHand,
  type NewVersionCheck,
} from "@/lib/new-version.ts";
import { WHATS_NEW, byMonth, type WhatsNewEntry } from "@/lib/whats-new.ts";
import { markWhatsNewRead, unreadWhatsNew } from "@/lib/whats-new-seen.ts";

/**
 * Where checking by hand has got: under way (downloading a new version, with how much of it is
 * there when that can be told), its answer, or how the switch it started went
 */
type CheckState =
  | NewVersionCheck
  | "checking"
  | { downloaded: number | null }
  | "switched"
  | "same";

/** "Checking…" stays up at least this long, so a quick answer doesn't look like nothing happened */
const SHORTEST_CHECK = Temporal.Duration.from({ milliseconds: 800 });

/** Each area's icon and colours, for the tile in front of an entry about it */
const AREA: Record<NonNullable<WhatsNewEntry["area"]>, { icon: Icon; tile: string }> = {
  shop: { icon: BasketIcon, tile: "bg-(--shop-tint) text-(--shop-fg)" },
  chores: { icon: BroomIcon, tile: "bg-(--cho-tint) text-(--cho-fg)" },
  meals: { icon: ForkKnifeIcon, tile: "bg-(--meal-tint) text-(--meal-fg)" },
  todos: { icon: ListChecksIcon, tile: "bg-(--todo-tint) text-(--todo-fg)" },
  home: { icon: HouseIcon, tile: "bg-(--home-tint) text-(--home-fg)" },
};
const WHOLE_APP = { icon: SparkleIcon, tile: "bg-muted text-muted-foreground" };

/**
 * What's new: the entries by month, newest first, one line each until it's tapped. At the foot, a
 * way to check for a new version by hand instead of waiting for the app to find it.
 */
export function WhatsNewPage() {
  // The marks stay while the page is open, though from now on nothing is unread
  const [unread] = useState(unreadWhatsNew);
  useEffect(markWhatsNewRead, []);
  // A switch by hand reloads onto this page: start by saying whether the new version came
  const [switched] = useState(takeSwitchByHand);
  const version = <VersionCheck before={switched} />;

  return (
    <SettingsPage title="What's new">
      {switched && version}
      {byMonth(WHATS_NEW).map(({ month, entries }) => (
        <section key={month}>
          <GroupHeading>{monthName(month)}</GroupHeading>
          <Group>
            {entries.map((entry) => (
              <Entry
                key={entry.id}
                entry={entry}
                isNew={unread.includes(entry.id)}
                startOpen={entry === WHATS_NEW[0]}
              />
            ))}
          </Group>
        </section>
      ))}
      {!switched && <div className="mt-10">{version}</div>}
    </SettingsPage>
  );
}

/** One change: its title and the start of its text, which unfolds with a way to see it */
function Entry({
  entry,
  isNew,
  startOpen,
}: {
  entry: WhatsNewEntry;
  isNew: boolean;
  startOpen: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const textId = useId();
  const { icon: AreaIcon, tile } = entry.area ? AREA[entry.area] : WHOLE_APP;
  return (
    <div>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={textId}
          onClick={() => setOpen(!open)}
          className="flex min-h-15 w-full items-center gap-3.5 px-4 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted"
        >
          <span
            aria-hidden
            className={cn("grid size-10 shrink-0 place-items-center rounded-[12px]", tile)}
          >
            <AreaIcon className="size-[22px]" />
          </span>
          <span className="min-w-0 flex-1 text-base font-[650] text-pretty">
            {entry.title}
            {isNew && (
              <span className="ml-2 rounded-md bg-area-tab px-[7px] py-0.5 align-[1px] text-xs font-bold text-area-tab-on">
                New
              </span>
            )}
          </span>
          <CaretDownIcon
            aria-hidden
            weight="bold"
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-(--ease-out) motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </button>
      </h3>
      <Fold open={open} speed="fast">
        <div id={textId} className="pr-4 pb-4 pl-[4.375rem]">
          <p className="text-[0.9375rem] text-pretty">{entry.body}</p>
          <div
            className={cn("mt-2 flex items-center justify-between gap-3", entry.link && "min-h-11")}
          >
            <span className="text-sm text-muted-foreground">{shortDate(entry.date)}</span>
            {entry.link && (
              <Link
                to={entry.link}
                className={buttonVariants({ variant: "secondary", size: "lg" })}
                aria-label={`Show me: ${entry.title}`}
              >
                Show me
              </Link>
            )}
          </div>
        </div>
      </Fold>
    </div>
  );
}

/** The row that looks for a new version, and says how that's going */
function VersionCheck({ before }: { before: "switched" | "same" | null }) {
  const [check, setCheck] = useState<CheckState | null>(before);
  const runCheck = async () => {
    setCheck("checking");
    const [found] = await Promise.all([
      checkForNewVersion((downloaded) => setCheck({ downloaded })),
      new Promise((resolve) => setTimeout(resolve, SHORTEST_CHECK.total("milliseconds"))),
    ]);
    setCheck(found);
  };
  const underWay =
    check === "checking" || check === "switching" || (typeof check === "object" && check !== null);

  return (
    <>
      <Group>
        <SettingButton
          icon={ArrowsClockwiseIcon}
          title="Check for a new version"
          sub={checkLine(check)}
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
    </>
  );
}

/** "2026-12" as "December 2026" */
function monthName(month: string) {
  return Temporal.PlainDate.from(`${month}-01`).toLocaleString("en-GB", {
    month: "long",
    year: "numeric",
  });
}

/** The check row's second line: how checking by hand is going, or which version this is */
function checkLine(check: CheckState | null): ReactNode {
  const built = builtTime();
  if (typeof check === "object" && check !== null) {
    // Screen readers hear "Downloading it…" once, not every new percentage
    return (
      <>
        Found one. Downloading it…{" "}
        <span aria-hidden>{check.downloaded !== null && `${check.downloaded}%`}</span>
      </>
    );
  }
  switch (check) {
    case null:
      return built && `This version: ${built}`;
    case "checking":
      return "Checking…";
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
