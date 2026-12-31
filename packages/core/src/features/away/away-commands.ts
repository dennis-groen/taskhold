import type { QueryClient } from "@tanstack/react-query";

import { startChange } from "../../lib/offline-changes.ts";
import { platform } from "../../lib/platform.ts";

import type { Trip, TripInput } from "./away.api.ts";
import { awayChanges } from "./away.changes.ts";
import { tripsQuery } from "./away.queries.ts";

export type AwayCommands = {
  plan: (input: TripInput) => void;
  change: (tripId: string, input: TripInput) => void;
  comeHome: (tripId: string, today: string) => void;
  comeHomeAlone: (tripId: string, today: string, memberId: string) => void;
  cancel: (tripId: string) => void;
};

export function awayCommands(queryClient: QueryClient): AwayCommands {
  const find = (tripId: string): Trip | undefined =>
    queryClient.getQueryData(tripsQuery().queryKey)?.find((trip) => trip.id === tripId);

  return {
    plan: (input) =>
      startChange(queryClient, awayChanges.set, { id: platform().newId(), ...input }),
    change: (tripId, input) => {
      const trip = find(tripId);
      if (!trip) return;
      const changes = changedFields(trip, input);
      if (Object.keys(changes).length === 0) return;
      startChange(queryClient, awayChanges.change, { tripId, changes });
    },
    comeHome: (tripId, today) => {
      if (!find(tripId)) return;
      startChange(
        queryClient,
        awayChanges.end,
        { tripId, today },
        { message: "Welcome back", detail: "Chores that waited are due from today." },
      );
    },
    comeHomeAlone: (tripId, today, memberId) => {
      if (!find(tripId)?.memberIds.includes(memberId)) return;
      startChange(
        queryClient,
        awayChanges.comeHomeAlone,
        { tripId, today, memberId, ownTripId: platform().newId() },
        { message: "Welcome back", detail: "Your chores that waited are due from today." },
      );
    },
    cancel: (tripId) => {
      if (!find(tripId)) return;
      startChange(queryClient, awayChanges.cancel, { tripId }, { message: "Time away called off" });
    },
  };
}

function changedFields(trip: Trip, input: TripInput): Partial<TripInput> {
  const sameMembers =
    trip.memberIds.length === input.memberIds.length &&
    input.memberIds.every((id) => trip.memberIds.includes(id));
  return {
    ...(input.firstDay !== trip.firstDay && { firstDay: input.firstDay }),
    ...(input.lastDay !== trip.lastDay && { lastDay: input.lastDay }),
    ...(!sameMembers && { memberIds: input.memberIds }),
  };
}
