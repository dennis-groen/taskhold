import { SuitcaseRollingIcon } from "@/components/icons.ts";
import { SettingLink } from "@/components/layout/SettingRow.tsx";
import { today as todayOnDevice } from "@/lib/dates.ts";

import type { PersonSummary } from "@/lib/shared-with.ts";

import { isOver, isUnderWay, tripHeadline, tripWhen } from "../away-text.ts";
import { useTrips } from "../away.hooks.ts";

/**
 * The Household page's way into time away, saying what's planned: the viewer's own next trip, or
 * else anyone's ("Sam is away · Back Mon 4 Jan"), or what it's for while there's none
 */
export function AwayLink({ viewerId, members }: { viewerId: string; members: PersonSummary[] }) {
  const today = todayOnDevice();
  const coming = useTrips().filter((trip) => !isOver(trip, today));
  const next = coming.find((trip) => trip.memberIds.includes(viewerId)) ?? coming[0];
  const sub = next
    ? next.memberIds.includes(viewerId)
      ? tripWhen(next, today)
      : `${tripHeadline(next, members, viewerId, today)} · ${tripWhen(next, today)}`
    : "Pause your chores while you're out";
  return (
    <SettingLink
      to="/household/away"
      icon={SuitcaseRollingIcon}
      title="Away"
      sub={sub}
      value={next?.memberIds.includes(viewerId) && isUnderWay(next, today) ? "Away now" : undefined}
    />
  );
}
