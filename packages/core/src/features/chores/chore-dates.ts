import { heldDueOn, type ChoreSchedule } from "@taskhold/api/chore-schedule";

import { anchored, ruleOf } from "../../lib/repeat-rules.ts";
import { firstName, type PersonSummary } from "../../lib/shared-with.ts";

import type { Chore, ChoreInput } from "./chores.api.ts";

export function scheduleOf({
  repeat,
  dueOn,
  lastCompletion,
}: Pick<Chore, "repeat" | "dueOn" | "lastCompletion">): ChoreSchedule {
  return {
    repeat: repeat && ruleOf(repeat),
    dueOn: dueOn === null ? null : Temporal.PlainDate.from(dueOn),
    last: lastCompletion && {
      on: Temporal.PlainDate.from(lastCompletion.completedOn),
      skipped: lastCompletion.skipped,
    },
  };
}

export function heldUntil(chore: { assignee: PersonSummary | null }, viewerId: string): string {
  return `Waits until ${whoIsBack(chore, viewerId)}`;
}

export function whoIsBack(chore: { assignee: PersonSummary | null }, viewerId: string): string {
  if (!chore.assignee) return "you're all back";
  if (chore.assignee.id === viewerId) return "you're back";
  return `${firstName(chore.assignee.name)}'s back`;
}

type DaysAway = { firstDay: string; lastDay: string; memberIds: readonly string[] };

export function dueOnceHome(
  { repeat, dueOn, assigneeId }: Pick<ChoreInput, "repeat" | "dueOn" | "assigneeId">,
  household: { trips: readonly DaysAway[]; memberIds: readonly string[]; today: string },
): string | null {
  const { trips, memberIds, today } = household;
  const schedule = scheduleOf({ repeat: anchored(repeat, dueOn), dueOn, lastCompletion: null });
  const shown = heldDueOn(
    { ...schedule, assigneeId },
    {
      trips: trips.map((trip) => ({
        firstDay: Temporal.PlainDate.from(trip.firstDay),
        lastDay: Temporal.PlainDate.from(trip.lastDay),
        memberIds: trip.memberIds,
      })),
      memberIds,
      today: Temporal.PlainDate.from(today),
    },
  );
  return shown.dueOn?.toString() ?? null;
}
