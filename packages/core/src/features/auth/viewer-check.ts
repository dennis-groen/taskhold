import type { QueryClient } from "@tanstack/react-query";

import {
  keepForOffline,
  keptForOffline,
  openOfflineCache,
  openSavedCopy,
} from "../../lib/offline-cache.ts";

import { ViewerUnavailableError, fetchViewer, type Viewer } from "./auth.api.ts";

export type SignedIn = {
  viewer: Viewer;
  offline: boolean;
  unconfirmed: boolean;
};

let known: SignedIn | null = null;
let answeredAt = -Infinity;

const RECENT = Temporal.Duration.from({ seconds: 5 });
let asking: Promise<SignedIn> | null = null;
let latest = 0;
const listeners = new Set<() => void>();
let changedUnheard = false;

export async function whoIsSignedIn(
  queryClient: QueryClient,
  { wait }: { wait: boolean },
): Promise<SignedIn> {
  const shown = known ?? (await savedOnDevice(queryClient));
  if (wait || !shown?.viewer.household) return ask(queryClient, { fresh: true });
  if (shown.offline || performance.now() - answeredAt > RECENT.total("milliseconds")) {
    void askInBackground(queryClient, shown);
  }
  return shown;
}

export function onSignedInChange(listener: () => void): () => void {
  listeners.add(listener);
  if (changedUnheard) {
    changedUnheard = false;
    listener();
  }
  return () => listeners.delete(listener);
}

async function askInBackground(queryClient: QueryClient, shown: SignedIn): Promise<void> {
  let answer: SignedIn;
  try {
    answer = await ask(queryClient, { fresh: false });
  } catch {
    if (!shown.unconfirmed || known) return;
    answer = { ...shown, offline: true, unconfirmed: false };
    known = answer;
  }
  if (sameAnswer(shown, answer)) return;
  if (listeners.size === 0) changedUnheard = true;
  for (const listener of listeners) listener();
}

function ask(queryClient: QueryClient, { fresh }: { fresh: boolean }): Promise<SignedIn> {
  if (asking && !fresh) return asking;
  const question = ++latest;
  const answer = askApi(queryClient, question).finally(() => {
    if (asking === answer) asking = null;
  });
  asking = answer;
  return answer;
}

async function askApi(queryClient: QueryClient, question: number): Promise<SignedIn> {
  let viewer: Viewer;
  try {
    viewer = await fetchViewer();
  } catch (error) {
    if (question !== latest) return newerAnswer(queryClient);
    if (!(error instanceof ViewerUnavailableError)) throw error;
    const saved = await savedOnDevice(queryClient);
    if (!saved) throw error;
    known = { ...saved, offline: true, unconfirmed: false };
    return known;
  }
  if (question !== latest) return newerAnswer(queryClient);
  await openOfflineCache(queryClient, viewer.user?.id ?? null);
  if (viewer.user) keepForOffline(queryClient, "viewer", viewer);
  known = { viewer, offline: false, unconfirmed: false };
  answeredAt = performance.now();
  return known;
}

function newerAnswer(queryClient: QueryClient): Promise<SignedIn> {
  if (asking) return asking;
  return known ? Promise.resolve(known) : ask(queryClient, { fresh: false });
}

function isKeptViewer(kept: unknown): kept is Viewer {
  return typeof kept === "object" && kept !== null && "user" in kept && "household" in kept;
}

async function savedOnDevice(queryClient: QueryClient): Promise<SignedIn | null> {
  await openSavedCopy(queryClient);
  const kept = keptForOffline(queryClient, "viewer");
  if (!isKeptViewer(kept) || !kept.user || !kept.household) return null;
  const demo: Viewer["demo"] | undefined = kept.demo;
  return {
    viewer: { ...kept, demo: demo ?? { available: false, endsAt: null } },
    offline: false,
    unconfirmed: true,
  };
}

function sameAnswer(a: SignedIn, b: SignedIn): boolean {
  return (
    a.offline === b.offline &&
    a.unconfirmed === b.unconfirmed &&
    JSON.stringify(a.viewer) === JSON.stringify(b.viewer)
  );
}
