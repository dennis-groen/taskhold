// Every change to time away: planning it, changing it, coming home early and cancelling it (see
// lib/offline-changes.ts). Time away changes when chores come due, so once one is saved the chores
// are refetched too (away-commands.ts). Their variables are saved on the device; change their
// shape only with care.
import { defineChange } from "@/lib/offline-changes.ts";

import {
  createTrip,
  deleteTrip,
  endTrip,
  updateTrip,
  type Trip,
  type TripInput,
} from "./away.api.ts";
import { tripsQuery } from "./away.queries.ts";

export type ChangeTrip = { tripId: string; changes: Partial<TripInput> };
export type EndTrip = { tripId: string; today: string };

const theTrips = () => tripsQuery().queryKey;

/** Soonest first, as the API lists them */
function inOrder(trips: Trip[]): Trip[] {
  return trips.toSorted((a, b) => a.firstDay.localeCompare(b.firstDay));
}

/** The day before `day` */
function dayBefore(day: string): string {
  return Temporal.PlainDate.from(day).subtract({ days: 1 }).toString();
}

const change = defineChange("away", "change", {
  idempotent: true,
  ordered: true,
  send: ({ tripId, changes }: ChangeTrip) => updateTrip(tripId, changes),
  target: theTrips,
  describe: () => "Changed time away",
  apply: (list, { tripId, changes }) =>
    inOrder(list.map((trip) => (trip.id === tripId ? { ...trip, ...changes } : trip))),
  failure: "Couldn't change your time away. Check your connection and try again.",
});

// The id comes from the app, so the API makes one trip from a second copy
const set = defineChange("away", "set", {
  idempotent: true,
  ordered: true,
  send: (trip: Trip) => createTrip(trip),
  target: theTrips,
  describe: () => "Planned time away",
  apply: (list, trip) => inOrder([...list.filter((other) => other.id !== trip.id), trip]),
  failure: "Couldn't plan your time away. Check your connection and try again.",
});

export const awayChanges = {
  set,
  change,

  // Ending it twice ends it on the same day
  end: defineChange("away", "end", {
    idempotent: true,
    ordered: true,
    send: ({ tripId, today }: EndTrip) => endTrip(tripId, today),
    target: theTrips,
    describe: () => "Came home early",
    // A trip that hasn't started goes altogether, as the API does
    apply: (list, { tripId, today }) =>
      list.flatMap((trip) => {
        if (trip.id !== tripId) return [trip];
        if (trip.firstDay >= today) return [];
        const lastDay = dayBefore(today);
        return [{ ...trip, lastDay: lastDay < trip.lastDay ? lastDay : trip.lastDay }];
      }),
    failure: "Couldn't end your time away. Check your connection and try again.",
    undo: {
      by: change,
      vars: ({ tripId, today }, before) => {
        const trip = before?.find((item) => item.id === tripId);
        // Only a trip under way is ended; one that hadn't started is cancelled instead
        return trip && trip.firstDay < today
          ? { tripId, changes: { lastDay: trip.lastDay } }
          : null;
      },
    },
  }),

  // A second delete does the same as the first
  cancel: defineChange("away", "cancel", {
    idempotent: true,
    ordered: true,
    send: (tripId: string) => deleteTrip(tripId),
    target: theTrips,
    describe: () => "Cancelled time away",
    apply: (list, tripId) => list.filter((trip) => trip.id !== tripId),
    failure: "Couldn't cancel your time away. Check your connection and try again.",
    undo: {
      by: set,
      vars: (tripId, before) => before?.find((trip) => trip.id === tripId) ?? null,
    },
  }),
};
