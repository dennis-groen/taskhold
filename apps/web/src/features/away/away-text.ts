// How time away is said on screen: who's away, when, and what waits for them. Days are the
// "YYYY-MM-DD" strings the API sends; "today" is the date on this device.
import { daysBetween, shortDate } from "@/lib/dates.ts";
import { firstName, namesList, type PersonSummary } from "@/lib/shared-with.ts";

import type { Trip } from "./away.api.ts";

type Days = Pick<Trip, "firstDay" | "lastDay">;

/** How far ahead a trip shows on the Chores page */
const SHOWN_DAYS_AHEAD = 14;

/** The first day home: the day after the last day away */
export function homeDay(trip: Pick<Trip, "lastDay">): string {
  return Temporal.PlainDate.from(trip.lastDay).add({ days: 1 }).toString();
}

/** "Sun 20 Dec – Sun 3 Jan", or one day */
export function dayRange(trip: Days): string {
  if (trip.firstDay === trip.lastDay) return shortDate(trip.firstDay);
  return `${shortDate(trip.firstDay)} – ${shortDate(trip.lastDay)}`;
}

export function isUnderWay(trip: Days, today: string): boolean {
  return trip.firstDay <= today && today <= trip.lastDay;
}

export function isOver(trip: Days, today: string): boolean {
  return trip.lastDay < today;
}

/** A trip under way, or one starting soon: the Chores page says so */
export function shownOnChores(trip: Days, today: string): boolean {
  if (isOver(trip, today)) return false;
  return daysBetween(today, trip.firstDay) <= SHOWN_DAYS_AHEAD;
}

/** "You and Sam are away", "Sam is away", "Everyone's away"; "… going away" before it starts */
export function tripHeadline(
  trip: Pick<Trip, "firstDay" | "lastDay" | "memberIds">,
  members: PersonSummary[],
  viewerId: string,
  today: string,
): string {
  const going = isUnderWay(trip, today) ? "away" : "going away";
  const names = namesOn(trip.memberIds, members, viewerId);
  if (members.length > 1 && trip.memberIds.length >= members.length) return `Everyone's ${going}`;
  if (names.length === 1 && names[0] === "You") return `You're ${going}`;
  return `${namesList(names)} ${names.length === 1 ? "is" : "are"} ${going}`;
}

/** "Back Sat 19 Dec" under way; "From tomorrow until Sun 3 Jan" or the days before it starts */
export function tripWhen(trip: Days, today: string): string {
  if (isUnderWay(trip, today)) {
    const home = homeDay(trip);
    return `Back ${daysBetween(today, home) === 1 ? "tomorrow" : shortDate(home)}`;
  }
  if (daysBetween(today, trip.firstDay) === 1)
    return `From tomorrow until ${shortDate(trip.lastDay)}`;
  return dayRange(trip);
}

/**
 * What the banner over Chores says, or null when no trip is under way or coming soon: the
 * viewer's own time away first, since it's the one they can change. `line` has a dot between its
 * parts, `spoken` a comma, which screen readers don't read out.
 */
export function choresBanner(
  trips: Trip[],
  household: { members: PersonSummary[]; viewerId: string; today: string; waiting: number },
): { headline: string; line: string; spoken: string; action: "Change" | "See" } | null {
  const { members, viewerId, today, waiting } = household;
  const shown = trips.filter((trip) => shownOnChores(trip, today));
  const trip = shown.find((each) => each.memberIds.includes(viewerId)) ?? shown[0];
  if (!trip) return null;
  const when = tripWhen(trip, today);
  const chores = waiting === 1 ? "1 chore waits" : `${waiting} chores wait`;
  return {
    headline: tripHeadline(trip, members, viewerId, today),
    line: waiting > 0 ? `${when} · ${chores}` : when,
    spoken: waiting > 0 ? `${when}, ${chores}` : when,
    action: trip.memberIds.includes(viewerId) ? "Change" : "See",
  };
}

/**
 * What a trip with these people on it does to the household's chores, for the sheet that sets it:
 * "Chores assigned to you wait until you're back. Sam keeps the shared ones going."
 */
export function whatWaits(memberIds: string[], members: PersonSummary[], viewerId: string): string {
  const back = memberIds.includes(viewerId) ? "you're" : "they're";
  if (members.every((member) => memberIds.includes(member.id))) {
    return `Every chore waits until ${back} back.`;
  }
  const away = namesOn(memberIds, members, viewerId);
  const home = namesOn(
    members.filter((member) => !memberIds.includes(member.id)).map((member) => member.id),
    members,
    viewerId,
  );
  const keeps = home.length === 1 && home[0] !== "You" ? "keeps" : "keep";
  return `Chores assigned to ${namesList(away.map(midSentence))} wait until ${back} back. ${namesList(home)} ${keeps} the shared ones going.`;
}

/** "You" first, then first names in the household's order */
function namesOn(memberIds: string[], members: PersonSummary[], viewerId: string): string[] {
  const on = members.filter((member) => memberIds.includes(member.id));
  return [
    ...on.filter((member) => member.id === viewerId).map(() => "You"),
    ...on.filter((member) => member.id !== viewerId).map((member) => firstName(member.name)),
  ];
}

function midSentence(name: string): string {
  return name === "You" ? "you" : name;
}
