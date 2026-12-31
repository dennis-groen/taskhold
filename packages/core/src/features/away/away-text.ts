import { daysBetween, shortDate } from "../../lib/dates.ts";
import { firstName, namesList, type PersonSummary } from "../../lib/shared-with.ts";

import type { Trip } from "./away.api.ts";

type Days = Pick<Trip, "firstDay" | "lastDay">;

const SHOWN_DAYS_AHEAD = 14;

export function homeDay(trip: Pick<Trip, "lastDay">): string {
  return Temporal.PlainDate.from(trip.lastDay).add({ days: 1 }).toString();
}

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

export function shownOnChores(trip: Days, today: string): boolean {
  if (isOver(trip, today)) return false;
  return daysBetween(today, trip.firstDay) <= SHOWN_DAYS_AHEAD;
}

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

export function tripWhen(trip: Days, today: string): string {
  if (isUnderWay(trip, today)) {
    const home = homeDay(trip);
    return `Back ${daysBetween(today, home) === 1 ? "tomorrow" : shortDate(home)}`;
  }
  if (daysBetween(today, trip.firstDay) === 1)
    return `From tomorrow until ${shortDate(trip.lastDay)}`;
  return dayRange(trip);
}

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
    line: when,
    spoken: waiting > 0 ? `${when}, ${chores}` : when,
    action: trip.memberIds.includes(viewerId) ? "Change" : "See",
  };
}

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
