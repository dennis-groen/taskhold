import {
  useMutationState,
  onlineManager,
  useQueries,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { errorCode } from "@/lib/api.ts";
import { changeFailed } from "@/lib/feedback.ts";
import { useWaitingVars } from "@/lib/offline-changes.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";
import { useMediaQuery } from "@/lib/use-media-query.ts";
import { useObjectUrl } from "@/lib/use-object-url.ts";

import { addTarget, targetList } from "./add-target.ts";
import { uploadedPhotoIds, waitingUploads } from "./item-photos.ts";
import { aislesFor, listAisles, type Aisles } from "./aisles.ts";
import type { Category } from "./categories.ts";
import { listPreview, type ListPreview } from "./list-preview.ts";
import type { BoughtItem, ShoppingList, ShoppingListSummary } from "./shopping.api.ts";
import { asksToTell, closeTripNews, lastTripHere, tripCommands, tripOf } from "./shopping-trip.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { listCommands, manageListCommands, type ManageListCommands } from "./shopping-commands.ts";
import { buyAgainFor, type BuyAgainFor } from "./buy-again.ts";
import {
  aislesQuery,
  historyQuery,
  isListGone,
  listQuery,
  photoQuery,
} from "./shopping.queries.ts";
import { LOAD_AHEAD } from "./lists-ahead.ts";
import { sendLines, type SendLines } from "./send-lines.ts";

/**
 * A list plus the changes people make to it (shopping-commands.ts decides what each sends and
 * says). Every change shows on screen straight away and is rolled back if the API rejects it.
 */
export function useShoppingList(listId: string, viewer: PersonSummary) {
  const queryClient = useQueryClient();
  const { data: list, error: refetchError } = useSuspenseQuery(listQuery(listId));
  return {
    list,
    /** Someone deleted the list while it was open */
    gone: isListGone(refetchError),
    ...listCommands(queryClient, listId, viewer),
  };
}

/**
 * An item's photo as a URL an <img> can show: from the device, else the API. `missing` once it's
 * neither on the device nor reachable (offline before it was ever kept, or gone).
 */
export function useItemPhoto(photoId: string | null): {
  url: string | null;
  missing: boolean;
  /** The household no longer keeps it (a housemate removed it while it was open) */
  gone: boolean;
  /** Asks the API again, after weak signal */
  retry: () => void;
} {
  const { data, isError, error, refetch } = useQuery({
    ...photoQuery(photoId ?? ""),
    enabled: photoId !== null,
  });
  const url = useObjectUrl(data);
  return {
    url,
    missing: isError,
    gone: errorCode(error) === "PHOTO_NOT_FOUND",
    retry: () => void refetch(),
  };
}

/** Photos taken on this device and still waiting to upload */
export function usePendingPhotoIds(): Set<string> {
  return new Set(useMutationState({ filters: waitingUploads, select: uploadedPhotoIds }).flat());
}

/**
 * Someone out shopping for the list (shopping-trip.ts decides what a start and an end do and say).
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
  const { trip, mine } = tripOf(list, viewer.id);
  // The open list marks what's new itself, so the "New on …" notification has said its piece:
  // closed as the list opens and each time it comes back to the front
  const myTripId = mine ? trip?.id : undefined;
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
    trip,
    mine,
    online,
    /** Ask "Out shopping? Tell the house": the viewer is ticking things with nobody out */
    asks:
      !trip &&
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
      await commands.start();
      setStarting(false);
    },
    end: commands.end,
  };
}

/**
 * Which aisle each item goes in, with the household's moved items, and the aisles in `order` (a
 * list's own, or the usual one when left out). By name alone until the moved items have loaded.
 */
export function useAisles(order?: readonly Category[] | null): Aisles {
  const choices = useQuery(aislesQuery()).data;
  return useMemo(() => aislesFor(choices, order), [choices, order]);
}

/**
 * A list's aisles (see useAisles), and whether it sorts into them at all or is a plain list.
 * Sorted, in the usual order, until the list is on the device.
 */
export function useListAisles(list: ShoppingList | undefined): Aisles {
  const { data: choices, status, fetchStatus } = useQuery(aislesQuery());
  return useMemo(
    () => listAisles({ choices, status, fetchStatus }, list),
    [choices, status, fetchStatus, list],
  );
}

/**
 * What a list has on it, for its row on the overview; undefined while it isn't on the device. The
 * first lists are loaded already (lists-ahead.ts) and follow housemates' changes while the overview
 * is open (`follow`); the ones below only show what an earlier visit left.
 */
export function useListPreview(
  listId: string,
  { follow, viewerId }: { follow: boolean; viewerId: string },
): ListPreview | undefined {
  const { data: list } = useQuery({
    ...listQuery(listId),
    enabled: follow,
    // Live updates and changes made here refetch it; polling every list would be too much
    refetchInterval: false,
  });
  const aisles = useListAisles(list);
  return list && listPreview(list, aisles, viewerId);
}

/**
 * The lists with their items, for telling what's on them from another area. The first lists follow
 * housemates' changes, as on the overview; one that isn't on the device is left out.
 */
export function useListsWithItems(lists: readonly ShoppingListSummary[]): ShoppingList[] {
  const results = useQueries({
    queries: lists.map(({ id }, index) => ({
      ...listQuery(id),
      enabled: index < LOAD_AHEAD,
      refetchInterval: false as const,
    })),
  });
  return results.flatMap(({ data }) => (data ? [data] : []));
}

/** The list the overview adds to, and picking another (add-target.ts) */
export function useAddTarget(lists: readonly ShoppingListSummary[]): {
  target: ShoppingListSummary | undefined;
  pick: (listId: string) => void;
} {
  const store = addTarget(useQueryClient());
  const picked = useSyncExternalStore(store.subscribe, store.picked);
  return { target: targetList(lists, picked), pick: store.pick };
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
  const aisles = useListAisles(list);
  return useMemo(
    () => buyAgainFor(history, list, listId, at, aisles),
    [history, list, listId, at, aisles],
  );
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

/** Whether an open list has Buy again as a panel beside it: where TwoColumns has room for two */
export function useBuyAgainBeside(): boolean {
  const wide = useMediaQuery("(width >= 80rem)");
  return useBuyAgainHistoryCount() > 0 && wide;
}

/**
 * Putting a few lines on a list at once, as `viewer` (send-lines.ts): what's waiting stays, what's
 * ticked is unticked, and one Undo takes it all back. Says so when the list can't be opened.
 */
export function useSendLines(viewer: PersonSummary) {
  const queryClient = useQueryClient();
  return (send: Omit<SendLines, "viewer">) => {
    sendLines(queryClient, { ...send, viewer }).catch((err: unknown) =>
      changeFailed(err, "Couldn't open that list. Check your connection and try again."),
    );
  };
}
