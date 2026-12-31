import { queryOptions } from "@tanstack/react-query";

import { errorCode } from "../../lib/api.ts";
import { isLive } from "../../lib/live-updates.ts";

import { fetchChore, fetchChores } from "./chores.api.ts";

export const choreKeys = {
  all: ["chores"] as const,
  list: () => [...choreKeys.all, "list"] as const,
  detail: (choreId: string) => [...choreKeys.all, "detail", choreId] as const,
};

const CHORES_POLL_INTERVAL = 10_000;

export const choresQuery = () =>
  queryOptions({
    queryKey: choreKeys.list(),
    queryFn: fetchChores,
    refetchInterval: () => (isLive() ? false : CHORES_POLL_INTERVAL),
  });

export const choreQuery = (choreId: string) =>
  queryOptions({
    queryKey: choreKeys.detail(choreId),
    queryFn: () => fetchChore(choreId),
    retry: (failureCount, error) => !isChoreGone(error) && failureCount < 3,
  });

export function isChoreGone(error: unknown): boolean {
  return errorCode(error) === "CHORE_NOT_FOUND";
}
