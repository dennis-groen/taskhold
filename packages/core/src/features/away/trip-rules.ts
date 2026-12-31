import { clashingTrip, MAX_TRIP_DAYS } from "@taskhold/api/trip-days";

import { daysBetween } from "../../lib/dates.ts";
import { firstName, type PersonSummary } from "../../lib/shared-with.ts";
import type { FieldProblem } from "../../lib/field-problem.ts";

import { isUnderWay } from "./away-text.ts";
import type { Trip, TripInput } from "./away.api.ts";

export type TripField = "firstDay" | "lastDay" | "who";

const NEW_TRIP = "";

type TripDays = Parameters<typeof clashingTrip>[0];

export function toTripDays(
  trip: Pick<Trip, "id" | "firstDay" | "lastDay" | "memberIds">,
): TripDays {
  return {
    id: trip.id,
    firstDay: Temporal.PlainDate.from(trip.firstDay),
    lastDay: Temporal.PlainDate.from(trip.lastDay),
    memberIds: trip.memberIds,
  };
}

type Context = {
  trip: Trip | null;
  trips: Trip[];
  members: PersonSummary[];
  viewerId: string;
  today: string;
};

type Problem = FieldProblem<TripField> | null;

export function whatsWrong(input: TripInput, context: Context): Problem {
  return daysProblem(input, context) ?? whoProblem(input, context) ?? clashProblem(input, context);
}

function daysProblem({ firstDay, lastDay }: TripInput, { trip, today }: Context): Problem {
  if (!firstDay) return { field: "firstDay", message: "Pick the first day you're away." };
  if (!lastDay) return { field: "lastDay", message: "Pick the last day you're away." };
  if (firstDay < today && firstDay !== trip?.firstDay) {
    return { field: "firstDay", message: "Pick a first day from today on." };
  }
  if (lastDay < today) return { field: "lastDay", message: "Pick a last day from today on." };
  if (lastDay < firstDay) {
    return { field: "lastDay", message: "The last day can't be before the first." };
  }
  if (daysBetween(firstDay, lastDay) >= MAX_TRIP_DAYS) {
    return { field: "lastDay", message: "Time away can last a year at most." };
  }
  return null;
}

function whoProblem({ memberIds }: TripInput, { trip, viewerId, today }: Context): Problem {
  if (memberIds.length === 0) return { field: "who", message: "Pick who's going." };
  if (!trip && !memberIds.includes(viewerId)) {
    return { field: "who", message: "Put yourself on it: everyone plans their own time away." };
  }
  if (trip && isUnderWay(trip, today) && !sameMembers(memberIds, trip.memberIds)) {
    const message = memberIds.includes(viewerId)
      ? "Who's going can't change once you've left."
      : "Back already? Tap I'm home instead.";
    return { field: "who", message };
  }
  return null;
}

function sameMembers(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

function clashProblem(
  input: TripInput,
  { trip, trips, members, viewerId, today }: Context,
): Problem {
  const found = clashingTrip(
    toTripDays({ ...input, id: trip?.id ?? NEW_TRIP }),
    trips.map(toTripDays),
  );
  const clash = found && trips.find((other) => other.id === found.id);
  if (!clash) return null;
  const { memberIds } = input;
  const who = members.find(
    (member) => clash.memberIds.includes(member.id) && memberIds.includes(member.id),
  );
  const name = !who || who.id === viewerId ? "You're" : `${firstName(who.name)} is`;
  const field = trip && isUnderWay(trip, today) ? "lastDay" : "firstDay";
  return { field, message: `${name} already away on some of those days.` };
}
