import { useState } from "react";

import {
  BellSlashIcon,
  CalendarBlankIcon,
  ClockCounterClockwiseIcon,
  PlusIcon,
  SuitcaseRollingIcon,
  UsersThreeIcon,
} from "@/components/icons.ts";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { SettingButton, SettingRow } from "@/components/layout/SettingRow.tsx";
import { Button } from "@/components/ui/button";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { firstName, namesList, type PersonSummary } from "@/lib/shared-with.ts";

import { isOver, isUnderWay, tripHeadline, tripWhen } from "../away-text.ts";
import type { Trip } from "../away.api.ts";
import { useTrips } from "../away.hooks.ts";
import { TripSheet, type Member } from "./TripSheet.tsx";

/**
 * Time away (GLOSSARY.md: Away): the household's trips under way and coming up, a way to plan
 * one, and what being away does. Only the people on a trip can change it; the rest see it.
 */
export function AwayPage({ viewerId, members }: { viewerId: string; members: Member[] }) {
  const today = todayOnDevice();
  const trips = useTrips();
  const [open, setOpen] = useState<Trip | "new" | null>(null);
  const shown = trips.filter((trip) => !isOver(trip, today));
  const now = shown.filter((trip) => isUnderWay(trip, today));
  const later = shown.filter((trip) => !isUnderWay(trip, today));
  const rows = { members, viewerId, today, onOpen: setOpen };
  // Under the last group of trips
  const plan = (
    <SettingButton
      icon={PlusIcon}
      title="Plan time away"
      aria-haspopup="dialog"
      onClick={() => setOpen("new")}
    />
  );

  return (
    <>
      {shown.length === 0 ? (
        <Intro onPlan={() => setOpen("new")} />
      ) : (
        <>
          {now.length > 0 && (
            <>
              <GroupHeading>Now</GroupHeading>
              <Group>
                <TripRows trips={now} {...rows} />
                {later.length === 0 && plan}
              </Group>
            </>
          )}
          {later.length > 0 && (
            <>
              <GroupHeading>Coming up</GroupHeading>
              <Group>
                <TripRows trips={later} {...rows} />
                {plan}
              </Group>
            </>
          )}
        </>
      )}

      <GroupHeading>While you're away</GroupHeading>
      <Group>
        <SettingRow
          icon={CalendarBlankIcon}
          title="Your chores wait"
          sub="They're due on your first day home."
        />
        <SettingRow
          icon={UsersThreeIcon}
          title="Shared chores carry on"
          sub="While anyone is home. They wait once everyone's away."
        />
        <SettingRow
          icon={BellSlashIcon}
          title="No reminders"
          sub="They start again on your first day home."
        />
        <SettingRow
          icon={ClockCounterClockwiseIcon}
          title="History stays as it was"
          sub="Nothing is marked as skipped."
        />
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

/** A row per trip: the people on it open it to change it; the rest only see it */
function TripRows({
  trips,
  members,
  viewerId,
  today,
  onOpen,
}: {
  trips: Trip[];
  members: PersonSummary[];
  viewerId: string;
  today: string;
  onOpen: (trip: Trip) => void;
}) {
  return trips.map((trip) => {
    const words = {
      title: tripHeadline(trip, members, viewerId, today),
      sub: tripWhen(trip, today),
    };
    return trip.memberIds.includes(viewerId) ? (
      <SettingButton
        key={trip.id}
        icon={SuitcaseRollingIcon}
        tone="plain"
        chevron
        aria-haspopup="dialog"
        onClick={() => onOpen(trip)}
        {...words}
      />
    ) : (
      <SettingRow
        key={trip.id}
        icon={SuitcaseRollingIcon}
        title={words.title}
        sub={`${words.sub} · ${changedBy(trip, members)}`}
      />
    );
  });
}

/** "Only Sam can change it", for the housemates who aren't on a trip */
function changedBy(trip: Trip, members: PersonSummary[]): string {
  const names = members
    .filter((member) => trip.memberIds.includes(member.id))
    .map((member) => firstName(member.name));
  return `Only ${namesList(names)} can change it`;
}

/** Nothing planned: what it's for, and the one thing to do */
function Intro({ onPlan }: { onPlan: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 pt-8 pb-6 text-center xl:items-start xl:px-1 xl:text-left">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
        <SuitcaseRollingIcon className="size-6" weight="duotone" aria-hidden />
      </span>
      <h2 className="text-[1.25rem] font-[800] tracking-[-0.01em]">Going away?</h2>
      <p className="max-w-[30ch] text-[0.9375rem] leading-6 text-pretty text-muted-foreground">
        Set the days you're away. Your chores wait until you're back, so there's nothing to skip.
      </p>
      <Button size="xl" className="mt-2 w-full max-w-xs" onClick={onPlan} aria-haspopup="dialog">
        <PlusIcon weight="bold" aria-hidden />
        Plan time away
      </Button>
    </div>
  );
}
