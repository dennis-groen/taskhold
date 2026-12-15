// Whether time away can be saved as picked: the API's rules, checked on the phone so a message
// sits with its field rather than arriving as a notice after the sheet has closed.
import { daysBetween } from "@/lib/dates.ts";
import { firstName, type PersonSummary } from "@/lib/shared-with.ts";
import type { FieldProblem } from "@/lib/use-field-errors.ts";

import { isUnderWay } from "./away-text.ts";
import type { Trip, TripInput } from "./away.api.ts";

export type TripField = "firstDay" | "lastDay" | "who";

/** The longest time away the API takes */
const MAX_DAYS = 366;

type Context = {
  /** The trip being changed; null while planning one */
  trip: Trip | null;
  trips: Trip[];
  members: PersonSummary[];
  viewerId: string;
  today: string;
};

type Problem = FieldProblem<TripField> | null;

/** Why the trip can't be saved yet, or null */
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
  if (daysBetween(firstDay, lastDay) >= MAX_DAYS) {
    return { field: "lastDay", message: "Time away can last a year at most." };
  }
  return null;
}

function whoProblem({ memberIds }: TripInput, { trip, viewerId, today }: Context): Problem {
  if (memberIds.length === 0) return { field: "who", message: "Pick who's going." };
  if (!trip && !memberIds.includes(viewerId)) {
    return { field: "who", message: "Put yourself on it: everyone plans their own time away." };
  }
  // Days already away can't be rewritten: coming home early is I'm home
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

/** Someone going is already away on one of the days */
function clashProblem(
  { firstDay, lastDay, memberIds }: TripInput,
  { trip, trips, members, viewerId, today }: Context,
): Problem {
  const clash = trips.find(
    (other) =>
      other.id !== trip?.id &&
      other.firstDay <= lastDay &&
      firstDay <= other.lastDay &&
      other.memberIds.some((id) => memberIds.includes(id)),
  );
  if (!clash) return null;
  const who = members.find(
    (member) => clash.memberIds.includes(member.id) && memberIds.includes(member.id),
  );
  const name = !who || who.id === viewerId ? "You're" : `${firstName(who.name)} is`;
  // Under way, the first day can't change, so the message goes with the last
  const field = trip && isUnderWay(trip, today) ? "lastDay" : "firstDay";
  return { field, message: `${name} already away on some of those days.` };
}
