import { useState } from "react";

import { PlusIcon, SuitcaseRollingIcon } from "@/components/icons.ts";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { SettingButton, SettingRow } from "@/components/layout/SettingRow.tsx";
import { GroupNote } from "@/components/layout/SettingsPage.tsx";
import { Button } from "@/components/ui/button";
import { today as todayOnDevice } from "@/lib/dates.ts";

import { isOver, isUnderWay, tripHeadline, tripWhen } from "../away-text.ts";
import type { Trip } from "../away.api.ts";
import { useTrips } from "../away.hooks.ts";
import { TripSheet, type Member } from "./TripSheet.tsx";

/**
 * Time away (GLOSSARY.md: Away): the household's trips still to come or under way, a way to plan
 * one, and what being away does. Only the people on a trip can change it; the rest see it.
 */
export function AwayPage({ viewerId, members }: { viewerId: string; members: Member[] }) {
  const today = todayOnDevice();
  const trips = useTrips();
  const [open, setOpen] = useState<Trip | "new" | null>(null);
  const shown = trips.filter((trip) => !isOver(trip, today));

  return (
    <>
      {shown.length === 0 ? (
        <Intro onPlan={() => setOpen("new")} />
      ) : (
        <>
          <GroupHeading>Planned</GroupHeading>
          <Group>
            {shown.map((trip) => {
              const words = {
                title: tripHeadline(trip, members, viewerId, today),
                sub: tripWhen(trip, today),
              };
              return trip.memberIds.includes(viewerId) ? (
                <SettingButton
                  key={trip.id}
                  icon={SuitcaseRollingIcon}
                  tone="plain"
                  aria-haspopup="dialog"
                  onClick={() => setOpen(trip)}
                  {...words}
                />
              ) : (
                // Only the people away change it
                <SettingRow key={trip.id} icon={SuitcaseRollingIcon} {...words} />
              );
            })}
            <SettingButton
              icon={PlusIcon}
              title="Plan time away"
              aria-haspopup="dialog"
              onClick={() => setOpen("new")}
            />
          </Group>
          {shown.some((trip) => isUnderWay(trip, today)) && (
            <GroupNote>Home early? Open your time away and tap I'm home.</GroupNote>
          )}
        </>
      )}

      <GroupHeading>While you're away</GroupHeading>
      <Group>
        <ul className="flex flex-col gap-2 px-4 py-3 text-[0.9375rem] text-pretty">
          <li>Chores assigned to you wait until your first day home.</li>
          <li>Chores for anyone carry on while someone is home, and wait once everyone is away.</li>
          <li>You get no reminders.</li>
          <li>Nothing is skipped, so their history stays as it was.</li>
        </ul>
      </Group>

      <TripSheet
        trip={open}
        trips={trips}
        members={members}
        viewerId={viewerId}
        today={today}
        onClose={() => setOpen(null)}
      />
    </>
  );
}

/** Nothing planned: what it's for, and the one thing to do */
function Intro({ onPlan }: { onPlan: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 pt-8 pb-6 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
        <SuitcaseRollingIcon className="size-7" weight="duotone" aria-hidden />
      </span>
      <h2 className="text-[1.375rem] font-[800] tracking-[-0.01em]">Going away?</h2>
      <p className="max-w-[32ch] text-[0.9375rem] leading-6 text-pretty text-muted-foreground">
        Set the days you're away. Your chores wait until you're back, so there's nothing to skip.
      </p>
      <Button size="xl" className="mt-2 w-full max-w-xs" onClick={onPlan} aria-haspopup="dialog">
        Plan time away
      </Button>
    </div>
  );
}
