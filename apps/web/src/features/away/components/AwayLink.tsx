import { SuitcaseRollingIcon } from "@/components/icons.ts";
import { SettingLink } from "@/components/layout/SettingRow.tsx";
import { today as todayOnDevice } from "@/lib/dates.ts";

import { isOver, isUnderWay, tripWhen } from "../away-text.ts";
import { useTrips } from "../away.hooks.ts";

/**
 * The Household page's way into time away, saying what's planned for the viewer: "Back Mon 4 Jan"
 * while they're away, the days of their next trip, or what it's for while there's none
 */
export function AwayLink({ viewerId }: { viewerId: string }) {
  const today = todayOnDevice();
  const next = useTrips().find((trip) => trip.memberIds.includes(viewerId) && !isOver(trip, today));
  return (
    <SettingLink
      to="/household/away"
      icon={SuitcaseRollingIcon}
      title="Away"
      sub={next ? tripWhen(next, today) : "Pause your chores while you're out"}
      value={next && isUnderWay(next, today) ? "Now" : undefined}
    />
  );
}
