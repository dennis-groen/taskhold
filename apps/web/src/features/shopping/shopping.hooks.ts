import {
  useMutationState,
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

export function useShoppingList(listId: string, viewer: PersonSummary) {
  const queryClient = useQueryClient();
  const { data: list, error: refetchError } = useSuspenseQuery(listQuery(listId));
  return {
    list,
    gone: isListGone(refetchError),
    ...listCommands(queryClient, listId, viewer),
  };
}

export function useItemPhoto(photoId: string | null): {
  url: string | null;
  missing: boolean;
  gone: boolean;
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

export function usePendingPhotoIds(): Set<string> {
  return new Set(useMutationState({ filters: waitingUploads, select: uploadedPhotoIds }).flat());
}

export function useAisles(order?: readonly Category[] | null): Aisles {
  const choices = useQuery(aislesQuery()).data;
  return useMemo(() => aislesFor(choices, order), [choices, order]);
}

export function useListAisles(list: ShoppingList | undefined): Aisles {
  const { data: choices, status, fetchStatus } = useQuery(aislesQuery());
  return useMemo(
    () => listAisles({ choices, status, fetchStatus }, list),
    [choices, status, fetchStatus, list],
  );
}

export function useListPreview(
  listId: string,
  { follow, viewerId }: { follow: boolean; viewerId: string },
): ListPreview | undefined {
  const { data: list } = useQuery({
    ...listQuery(listId),
    enabled: follow,
    refetchInterval: false,
  });
  const aisles = useListAisles(list);
  return list && listPreview(list, aisles, viewerId);
}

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

export function useAddTarget(lists: readonly ShoppingListSummary[]): {
  target: ShoppingListSummary | undefined;
  pick: (listId: string) => void;
} {
  const store = addTarget(useQueryClient());
  const picked = useSyncExternalStore(store.subscribe, store.picked);
  return { target: targetList(lists, picked), pick: store.pick };
}

export function useManageLists(): ManageListCommands {
  return manageListCommands(useQueryClient());
}

export function usePendingToggleIds(): Set<string> {
  return new Set(useWaitingVars(shoppingChanges.toggle).map((vars) => vars.itemId));
}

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

const NO_HISTORY: BoughtItem[] = [];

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

export function useBuyAgainHistoryCount(): number {
  const history = useQuery(historyQuery()).data ?? NO_HISTORY;
  return history.length;
}

export function useBuyAgainBeside(): boolean {
  const wide = useMediaQuery("(width >= 80rem)");
  return useBuyAgainHistoryCount() > 0 && wide;
}

export function useSendLines(viewer: PersonSummary) {
  const queryClient = useQueryClient();
  return (send: Omit<SendLines, "viewer">) => {
    sendLines(queryClient, { ...send, viewer }).catch((err: unknown) =>
      changeFailed(err, "Couldn't open that list. Check your connection and try again."),
    );
  };
}
