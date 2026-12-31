import { SuitcaseRollingIcon } from "@/components/icons.ts";
import { SettingLink } from "@/components/layout/SettingRow.tsx";
import { today as todayOnDevice } from "@taskhold/core/lib/dates.ts";

import type { PersonSummary } from "@taskhold/core/lib/shared-with.ts";

import { isOver, tripHeadline, tripWhen } from "@taskhold/core/features/away/away-text.ts";
import { useTrips } from "@taskhold/core/features/away/away.hooks.ts";

export function AwayLink({ viewerId, members }: { viewerId: string; members: PersonSummary[] }) {
  const today = todayOnDevice();
  const coming = useTrips().filter((trip) => !isOver(trip, today));
  const next = coming.find((trip) => trip.memberIds.includes(viewerId)) ?? coming[0];
  const sub = next
    ? next.memberIds.includes(viewerId)
      ? tripWhen(next, today)
      : `${tripHeadline(next, members, viewerId, today)} · ${tripWhen(next, today)}`
    : "Chores wait while you're out";
  return <SettingLink to="/household/away" icon={SuitcaseRollingIcon} title="Away" sub={sub} />;
}
