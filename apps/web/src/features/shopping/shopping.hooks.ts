import { onlineManager, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { changeFailed, inform } from "@/lib/feedback.ts";
import { useWaitingVars } from "@/lib/offline-changes.ts";
import { firstName, type PersonSummary } from "@/lib/shared-with.ts";

import {
  endTrip,
  startTrip,
  type BoughtItem,
  type ShoppingList,
  type ShoppingTrip,
} from "./shopping.api.ts";
import { tripStartFailure } from "./shopping-trip.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { listCommands, manageListCommands, type ManageListCommands } from "./shopping-commands.ts";
import { buyAgainFor, type BuyAgainFor } from "./buy-again.ts";
import { historyQuery, isListGone, listQuery } from "./shopping.queries.ts";
import { sendLines, type SendLines } from "./send-lines.ts";
import { m } from "@/paraglide/messages.js";

/**
 * A list plus the changes people make to it (shopping-commands.ts decides what each sends and
 * says). Every change shows on screen straight away and is rolled back if the API rejects it.
 */
export function useShoppingList(listId: string, viewer: PersonSummary) {
  const { data: list, error: refetchError } = useSuspenseQuery(listQuery(listId));
  return {
    list,
    /** Someone deleted the list while it was open */
    gone: isListGone(refetchError),
    ...listCommands(useQueryClient(), listId, viewer),
  };
}

/**
 * Someone out shopping for the list. Needs a connection on purpose: a ping that waits offline and
 * goes out at the checkout is worse than none, so this is a plain call, not an offline change.
 */
export function useShoppingTrip(listId: string, viewer: PersonSummary) {
  const queryClient = useQueryClient();
  const { data: list } = useSuspenseQuery(listQuery(listId));
  const [starting, setStarting] = useState(false);
  const online = useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
  );
  // A list saved on the device before trips existed has no trip field
  const trip = list.trip ?? null;

  function setTrip(next: ShoppingTrip | null) {
    queryClient.setQueryData(listQuery(listId).queryKey, (current: ShoppingList | undefined) =>
      current ? { ...current, trip: next } : current,
    );
  }

  return {
    trip,
    mine: trip?.shopper?.id === viewer.id,
    online,
    starting,
    start: async () => {
      setStarting(true);
      // Started inside the chain, so anything that throws on the way still ends in the notice
      await Promise.resolve()
        .then(() => startTrip(listId, crypto.randomUUID()))
        .then((started) => {
          setTrip(started);
          if (started.shopper && started.shopper.id !== viewer.id) {
            inform(
              m.shopping_already_out({ name: firstName(started.shopper.name) }),
              m.shopping_already_out_detail(),
            );
          }
        })
        .catch((err: unknown) => changeFailed(err, tripStartFailure(err)))
        .finally(() => setStarting(false));
    },
    end: async () => {
      setTrip(null);
      try {
        await endTrip(listId);
      } catch (err) {
        await queryClient.invalidateQueries({ queryKey: listQuery(listId).queryKey });
        changeFailed(err, m.shopping_trip_end_failed());
      }
    },
  };
}

/** Making, renaming and deleting lists (shopping-commands.ts) */
export function useManageLists(): ManageListCommands {
  return manageListCommands(useQueryClient());
}

/** Item ids whose ticks are saved on this device and still waiting to reach the server */
export function usePendingToggleIds(): Set<string> {
  return new Set(useWaitingVars(shoppingChanges.toggle).map((vars) => vars.itemId));
}

/**
 * Buy again for a list (see buyAgainFor), judged at `now`: leave it out to judge it once per screen,
 * so chips don't reshuffle while someone is picking. Nothing until the history has loaded.
 */
export function useBuyAgainFor(listId: string | undefined, now?: Temporal.Instant): BuyAgainFor {
  const history = useQuery(historyQuery()).data ?? NO_HISTORY;
  const { data: list } = useQuery({ ...listQuery(listId ?? ""), enabled: listId !== undefined });
  const [screenNow] = useState(() => Temporal.Now.instant());
  const at = now ?? screenNow;
  return useMemo(() => buyAgainFor(history, list, listId, at), [history, list, listId, at]);
}

/** One empty history, so "not loaded yet" doesn't hand memos a new array every render */
const NO_HISTORY: BoughtItem[] = [];

/**
 * "Now", read again each time the app comes back to the foreground, so a badge counted yesterday
 * doesn't stay stale on a phone that kept the app open overnight.
 */
export function useNowSinceForeground(): Temporal.Instant {
  const [now, setNow] = useState(() => Temporal.Now.instant());
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") setNow(Temporal.Now.instant());
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, []);
  return now;
}

/** Number of past buys stored for the household, for deciding whether to show Buy again triggers */
export function useBuyAgainHistoryCount(): number {
  const history = useQuery(historyQuery()).data ?? NO_HISTORY;
  return history.length;
}

/**
 * Putting a few lines on a list at once, as `viewer` (send-lines.ts): what's waiting stays, what's
 * ticked is unticked, and one Undo takes it all back. Says so when the list can't be opened.
 */
export function useSendLines(viewer: PersonSummary) {
  const queryClient = useQueryClient();
  return (send: Omit<SendLines, "viewer">) => {
    sendLines(queryClient, { ...send, viewer }).catch((err: unknown) =>
      changeFailed(err, m.shopping_list_open_failed()),
    );
  };
}
