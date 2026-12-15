// What each thing a person does to time away sends, and what the toast after it says. Each reads
// the trips on the device, does nothing when there's nothing to act on, and runs the change
// (away.changes.ts). The hooks only hand it the QueryClient; components only show the outcome.
import type { QueryClient } from "@tanstack/react-query";

import { refetchArea, runChange, type Change, type UndoOffer } from "@/lib/offline-changes.ts";

import type { Trip, TripInput } from "./away.api.ts";
import { awayChanges } from "./away.changes.ts";
import { tripsQuery } from "./away.queries.ts";

export type AwayCommands = {
  /** Shown straight away; no toast, since the screen shows it */
  plan: (input: TripInput) => void;
  /** Sends only what's different from the trip, and nothing when nothing is */
  change: (tripId: string, input: TripInput) => void;
  /** Ends a trip under way: `today` is the first day home. With Undo. */
  comeHome: (tripId: string, today: string) => void;
  /**
   * Ends a trip under way for `memberId` alone, the others staying away: their days so far become
   * a trip of their own. With Undo.
   */
  comeHomeAlone: (tripId: string, today: string, memberId: string) => void;
  /** Takes a trip off altogether, with Undo */
  cancel: (tripId: string) => void;
};

export function awayCommands(queryClient: QueryClient): AwayCommands {
  /**
   * Runs the change, then refetches the chores: which of them are held is the API's to work out.
   * (Housemates' apps hear about both through live updates.)
   */
  function start<Vars>(change: Change<Vars>, vars: Vars, offer?: UndoOffer) {
    runChange(queryClient, change, vars, offer)
      .then(() => refetchArea(queryClient, "chores"))
      // A failure rolls back and says so by itself
      .catch(() => {});
  }

  const find = (tripId: string): Trip | undefined =>
    queryClient.getQueryData(tripsQuery().queryKey)?.find((trip) => trip.id === tripId);

  return {
    plan: (input) => start(awayChanges.set, { id: crypto.randomUUID(), ...input }),
    change: (tripId, input) => {
      const trip = find(tripId);
      if (!trip) return;
      const changes = changedFields(trip, input);
      if (Object.keys(changes).length === 0) return;
      start(awayChanges.change, { tripId, changes });
    },
    comeHome: (tripId, today) => {
      if (!find(tripId)) return;
      start(
        awayChanges.end,
        { tripId, today },
        { message: "Welcome back", detail: "Chores that waited are due from today." },
      );
    },
    comeHomeAlone: (tripId, today, memberId) => {
      if (!find(tripId)?.memberIds.includes(memberId)) return;
      start(
        awayChanges.comeHomeAlone,
        { tripId, today, memberId, ownTripId: crypto.randomUUID() },
        { message: "Welcome back", detail: "Your chores that waited are due from today." },
      );
    },
    cancel: (tripId) => {
      if (!find(tripId)) return;
      start(awayChanges.cancel, { tripId }, { message: "Time away called off" });
    },
  };
}

/** Only what's different, so a housemate's change to the rest stays */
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
