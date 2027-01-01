import { useSyncExternalStore } from "react";

import { readStorage, removeStorage, writeStorage } from "@taskhold/core/lib/device-storage.ts";

export type NewVersionCheck = "switching" | "waiting" | "latest" | "failed";

export type CheckState =
  | NewVersionCheck
  | "checking"
  | { downloaded: number | null }
  | "switched"
  | "same";

type OnDownload = (percent: number | null) => void;

type CheckNow = (onDownload: OnDownload) => Promise<NewVersionCheck>;

let checkNow: CheckNow | null = null;

export function provideNewVersionCheck(check: CheckNow): () => void {
  checkNow = check;
  return () => {
    if (checkNow === check) checkNow = null;
  };
}

export async function checkForNewVersion(onDownload: OnDownload): Promise<NewVersionCheck> {
  if (!checkNow) return "latest";
  return checkNow(onDownload);
}

let newVersionReady = false;
const readyListeners = new Set<() => void>();

export function announceNewVersion(): void {
  newVersionReady = true;
  for (const listener of readyListeners) listener();
}

export function useNewVersionReady(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      readyListeners.add(onChange);
      return () => readyListeners.delete(onChange);
    },
    () => newVersionReady,
  );
}

export function shownCheck(check: CheckState | null, ready: boolean): CheckState | null {
  const isDone = check === null || check === "latest" || check === "switched";
  return ready && isDone ? "waiting" : check;
}

const rawBuiltAt: unknown = import.meta.env.VITE_BUILT_AT;
export const BUILT_AT: string | undefined = typeof rawBuiltAt === "string" ? rawBuiltAt : undefined;

const SWITCHED_FROM_KEY = "taskhold-switched-by-hand-from";

export function rememberSwitchByHand(): void {
  if (BUILT_AT) writeStorage(SWITCHED_FROM_KEY, BUILT_AT);
}

export function takeSwitchByHand(): "switched" | "same" | null {
  const from = readStorage(SWITCHED_FROM_KEY);
  if (from === null) return null;
  removeStorage(SWITCHED_FROM_KEY);
  return switchOutcome(from, BUILT_AT);
}

const MISSING_PAGE_KEY = "taskhold-missing-page-from";

export function rememberMissingPage(): boolean {
  return writeStorage(MISSING_PAGE_KEY, BUILT_AT ?? "");
}

export function takeMissingPage(): boolean {
  const from = readStorage(MISSING_PAGE_KEY);
  removeStorage(MISSING_PAGE_KEY);
  return from === (BUILT_AT ?? "");
}

export function isMissingPageFile(error: unknown): boolean {
  return (
    error instanceof Error &&
    /^(Failed to fetch|error loading) dynamically imported module|^Importing a module script failed/.test(
      error.message,
    )
  );
}

export function switchOutcome(from: string, builtAt: string | undefined): "switched" | "same" {
  return from === builtAt ? "same" : "switched";
}
