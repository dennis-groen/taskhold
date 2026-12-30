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
    mine: me !== null,
    others,
    online,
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

export function useFinish(now: { trip: TripView; itemCount: number }) {
  const [state, setState] = useState<Finish>({ trip: now.trip, finished: null, company: null });
  const next = finishFor(state, now);
  if (next !== state) setState(next);
  return {
    finished: next.finished,
    finishedSays: finishedWords(next),
    finish: (done: boolean) => setState({ ...next, finished: done ? "here" : null, company: null }),
  };
}

export function useCompany(trip: TripView, items: readonly ShoppingItem[]): Company {
  const { me } = trip;
  const ticks = me ? items.filter((item) => item.checkedBy?.id === me.id).length : 0;
  const now = { trip, ticks };
  const [state, setState] = useState(() => companyAt(now));
  const next = companyFor(state, now);
  if (next !== state) setState(next);
  return next;
}
