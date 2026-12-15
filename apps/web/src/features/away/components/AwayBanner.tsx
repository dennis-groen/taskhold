import { Link } from "@tanstack/react-router";

import { CaretRightIcon, SuitcaseRollingIcon } from "@/components/icons.ts";
import { today as todayOnDevice } from "@/lib/dates.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";

import { choresBanner } from "../away-text.ts";
import { useTrips } from "../away.hooks.ts";

/**
 * Over the Chores list while time away is under way or starting soon: who's away, until when, and
 * how many chores wait for them. Tapping it opens Away, where the people on it change it or come
 * home early.
 */
export function AwayBanner({
  viewerId,
  members,
  waiting,
}: {
  viewerId: string;
  members: PersonSummary[];
  /** How many chores are held now */
  waiting: number;
}) {
  const banner = choresBanner(useTrips(), { members, viewerId, today: todayOnDevice(), waiting });
  if (!banner) return null;
  const { headline, line, spoken, action } = banner;
  return (
    <Link
      to="/household/away"
      aria-label={`${headline}. ${spoken}. ${action} time away`}
      className="mx-1 mt-3 flex min-h-16 items-center gap-3 rounded-2xl bg-area-tint py-2.5 pr-3 pl-3 outline-none transition-opacity duration-150 focus-visible:ring-3 focus-visible:ring-ring/80 active:opacity-70"
    >
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-full bg-card/70 text-area-fg"
      >
        <SuitcaseRollingIcon weight="duotone" className="size-[22px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-[700]">{headline}</span>
        <span className="block truncate text-sm text-muted-foreground">{line}</span>
      </span>
      <span className="flex shrink-0 items-center gap-0.5 text-sm font-[750] text-area-fg">
        {action}
        <CaretRightIcon aria-hidden weight="bold" className="size-3.5" />
      </span>
    </Link>
  );
}
