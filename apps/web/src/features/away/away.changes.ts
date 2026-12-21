// Every change to time away: planning it, changing it, coming home early and cancelling it (see
// lib/offline-changes.ts). Time away changes when chores come due, so each declares that it changes
// the chores too, and they're refetched once it's saved, Undo and a restart included. Their
// variables are saved on the device; change their shape only with care.
import { defineChange } from "@/lib/offline-changes.ts";

import {
  comeHomeAlone,
  createTrip,
  deleteTrip,
  endTrip,
  rejoinTrip,
  updateTrip,
  type Trip,
  type TripInput,
} from "./away.api.ts";
import { tripsQuery } from "./away.queries.ts";

export type ChangeTrip = { tripId: string; changes: Partial<TripInput> };
export type EndTrip = { tripId: string; today: string };
/** Coming home alone: `memberId` is the person (the viewer), `ownTripId` the trip it makes */
export type LeaveTrip = { tripId: string; today: string; memberId: string; ownTripId: string };
export type RejoinTrip = { tripId: string; memberId: string; ownTripId: string };

/**
 * Every change to time away shows in the trips, and changes which chores are held: that's the
 * API's to work out (ADR 0007), so the chores are refetched once it's saved
 */
const ofTrips = { target: () => tripsQuery().queryKey, alsoChanges: ["chores"] } as const;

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
  ...ofTrips,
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
  ...ofTrips,
  describe: () => "Planned time away",
  apply: (list, trip) => inOrder([...list.filter((other) => other.id !== trip.id), trip]),
  failure: "Couldn't plan your time away. Check your connection and try again.",
});

// A second copy is folded back the same way, or finds it folded already
const rejoin = defineChange("away", "rejoin", {
  idempotent: true,
  ordered: true,
  send: ({ tripId, ownTripId }: RejoinTrip) => rejoinTrip(tripId, ownTripId),
  ...ofTrips,
  describe: () => "Went back to being away",
  apply: (list, { tripId, memberId, ownTripId }) =>
    list.flatMap((trip) => {
      if (trip.id === ownTripId) return [];
      if (trip.id !== tripId || trip.memberIds.includes(memberId)) return [trip];
      return [{ ...trip, memberIds: [...trip.memberIds, memberId] }];
    }),
  failure: "Couldn't put you back on your time away. Check your connection and try again.",
});

export const awayChanges = {
  set,
  change,
  rejoin,

  // Sent twice, the API answers with the trip the first one made
  comeHomeAlone: defineChange("away", "come-home-alone", {
    idempotent: true,
    ordered: true,
    send: ({ tripId, today, ownTripId }: LeaveTrip) => comeHomeAlone(tripId, today, ownTripId),
    ...ofTrips,
    describe: () => "Came home early",
    // As the API does: off the trip, and the days so far, if any, a trip of their own
    apply: (list, { tripId, today, memberId, ownTripId }) => {
      const trip = list.find((each) => each.id === tripId);
      if (!trip?.memberIds.includes(memberId)) return list;
      const rest = list.map((each) =>
        each.id === tripId
          ? { ...each, memberIds: each.memberIds.filter((id) => id !== memberId) }
          : each,
      );
      if (trip.firstDay >= today) return rest;
      const yesterday = dayBefore(today);
      const lastDay = yesterday < trip.lastDay ? yesterday : trip.lastDay;
      return inOrder([
        ...rest,
        { id: ownTripId, firstDay: trip.firstDay, lastDay, memberIds: [memberId] },
      ]);
    },
    failure: "Couldn't end your time away. Check your connection and try again.",
    undo: {
      by: rejoin,
      vars: ({ tripId, memberId, ownTripId }) => ({ tripId, memberId, ownTripId }),
    },
  }),

  // Ending it twice ends it on the same day
  end: defineChange("away", "end", {
    idempotent: true,
    ordered: true,
    send: ({ tripId, today }: EndTrip) => endTrip(tripId, today),
    ...ofTrips,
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
    send: ({ tripId }: { tripId: string }) => deleteTrip(tripId),
    ...ofTrips,
    describe: () => "Called off time away",
    apply: (list, { tripId }) => list.filter((trip) => trip.id !== tripId),
    failure: "Couldn't call off your time away. Check your connection and try again.",
    undo: {
      by: set,
      vars: ({ tripId }, before) => before?.find((trip) => trip.id === tripId) ?? null,
    },
  }),
};
