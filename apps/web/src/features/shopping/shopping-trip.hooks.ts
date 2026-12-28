import { useEffect, useState, useSyncExternalStore } from "react";
import { onlineManager, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import type { PersonSummary } from "@/lib/shared-with.ts";

import { finishedWords, finishFor, type Finish } from "./list-board.ts";
import {
  asksToTell,
  closeTripNews,
  lastTripHere,
  tripCommands,
  tripOf,
  type TripView,
} from "./shopping-trip.ts";
import type { ShoppingItem } from "./shopping.api.ts";
import { listQuery } from "./shopping.queries.ts";
import { companyAt, companyFor, type Company } from "./trip-company.ts";

/**
 * Who's out shopping for the list (shopping-trip.ts decides what a start and an end do and say).
 * Needs a connection on purpose: a ping that waits offline and goes out at the checkout is worse
 * than none, so this is a plain call, not an offline change.
 */
export function useShoppingTrip(listId: string, viewer: PersonSummary, hasHousemates: boolean) {
  const { data: list } = useSuspenseQuery(listQuery(listId));
  const commands = tripCommands(useQueryClient(), listId, viewer);
  const [starting, setStarting] = useState(false);
  const online = useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
  );
  const trip = tripOf(list, viewer.id);
  const { me, others } = trip;
  // The open list marks what's new itself, so the "New on …" notification has said its piece:
  // closed as the list opens and each time it comes back to the front
  const myTripId = me ? trip.trip?.id : undefined;
  useEffect(() => {
    if (!myTripId) return;
    const close = () => {
      if (document.visibilityState === "visible") void closeTripNews(myTripId);
    };
    close();
    document.addEventListener("visibilitychange", close);
    return () => document.removeEventListener("visibilitychange", close);
  }, [myTripId]);

  return {
    /** The viewer is out shopping for the list */
    mine: me !== null,
    /** Everyone else who is */
    others,
    online,
    /** Stand out: the viewer is ticking things without being on a trip */
    asks:
      !me &&
      asksToTell({
        items: list.items,
        viewerId: viewer.id,
        now: Temporal.Now.instant(),
        online,
        hasHousemates,
        lastTrip: lastTripHere(),
      }),
    starting,
    start: async () => {
      setStarting(true);
      const out = await commands.start();
      setStarting(false);
      return out;
    },
    end: commands.end,
  };
}

/**
 * Whether the list's shopping is done, so once it's empty it says so instead of asking for a first
 * item: cleared here with everything ticked (`finish`), or by someone the viewer was out with
 * (finishFor)
 */
export function useFinish(now: { trip: TripView; itemCount: number }) {
  const [state, setState] = useState<Finish>({ trip: now.trip, finished: null, company: null });
  const next = finishFor(state, now);
  if (next !== state) setState(next);
  return {
    finished: next.finished,
    /** What the empty list says then */
    finishedSays: finishedWords(next),
    finish: (done: boolean) => setState({ ...next, finished: done ? "here" : null, company: null }),
  };
}

/** Who joins and leaves while the viewer is out (companyFor) */
export function useCompany(trip: TripView, items: readonly ShoppingItem[]): Company {
  const { me } = trip;
  const ticks = me ? items.filter((item) => item.checkedBy?.id === me.id).length : 0;
  const now = { trip, ticks };
  const [state, setState] = useState(() => companyAt(now));
  const next = companyFor(state, now);
  if (next !== state) setState(next);
  return next;
}
