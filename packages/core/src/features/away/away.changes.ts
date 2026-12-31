import { comeHome } from "@taskhold/api/trip-days";

import { defineChange } from "../../lib/offline-changes.ts";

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
import { toTripDays } from "./trip-rules.ts";

export type ChangeTrip = { tripId: string; changes: Partial<TripInput> };
export type EndTrip = { tripId: string; today: string };
export type LeaveTrip = { tripId: string; today: string; memberId: string; ownTripId: string };
export type RejoinTrip = { tripId: string; memberId: string; ownTripId: string };

const ofTrips = { target: () => tripsQuery().queryKey, alsoChanges: ["chores"] } as const;

function inOrder(trips: Trip[]): Trip[] {
  return trips.toSorted((a, b) => a.firstDay.localeCompare(b.firstDay));
}

function endedTrip(trip: Trip, today: string): Trip[] {
  const plan = comeHome(toTripDays(trip), Temporal.PlainDate.from(today));
  switch (plan.kind) {
    case "drop":
      return [];
    case "shorten":
      return [{ ...trip, lastDay: plan.lastDay.toString() }];
    case "unchanged":
    case "leave":
      return [trip];
  }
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

const set = defineChange("away", "set", {
  idempotent: true,
  ordered: true,
  send: (trip: Trip) => createTrip(trip),
  ...ofTrips,
  describe: () => "Planned time away",
  apply: (list, trip) => inOrder([...list.filter((other) => other.id !== trip.id), trip]),
  failure: "Couldn't plan your time away. Check your connection and try again.",
});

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

  comeHomeAlone: defineChange("away", "come-home-alone", {
    idempotent: true,
    ordered: true,
    send: ({ tripId, today, ownTripId }: LeaveTrip) => comeHomeAlone(tripId, today, ownTripId),
    ...ofTrips,
    describe: () => "Came home early",
    apply: (list, { tripId, today, memberId, ownTripId }) => {
      const trip = list.find((each) => each.id === tripId);
      if (!trip?.memberIds.includes(memberId)) return list;
      const plan = comeHome(toTripDays(trip), Temporal.PlainDate.from(today), {
        person: memberId,
      });
      if (plan.kind !== "leave") {
        return list.flatMap((each) => (each.id === tripId ? endedTrip(each, today) : [each]));
      }
      const rest = list.map((each) =>
        each.id === tripId ? { ...each, memberIds: plan.others } : each,
      );
      if (!plan.ownDays) return rest;
      const own: Trip = {
        id: ownTripId,
        firstDay: plan.ownDays.firstDay.toString(),
        lastDay: plan.ownDays.lastDay.toString(),
        memberIds: [memberId],
      };
      return inOrder([...rest, own]);
    },
    failure: "Couldn't end your time away. Check your connection and try again.",
    undo: {
      by: rejoin,
      vars: ({ tripId, memberId, ownTripId }) => ({ tripId, memberId, ownTripId }),
    },
  }),

  end: defineChange("away", "end", {
    idempotent: true,
    ordered: true,
    send: ({ tripId, today }: EndTrip) => endTrip(tripId, today),
    ...ofTrips,
    describe: () => "Came home early",
    apply: (list, { tripId, today }) =>
      list.flatMap((trip) => (trip.id === tripId ? endedTrip(trip, today) : [trip])),
    failure: "Couldn't end your time away. Check your connection and try again.",
    undo: {
      by: change,
      vars: ({ tripId, today }, before) => {
        const trip = before?.find((item) => item.id === tripId);
        return trip && trip.firstDay < today
          ? { tripId, changes: { lastDay: trip.lastDay } }
          : null;
      },
    },
  }),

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
