// Who is signed in, without making people wait for the server on every page change. The API is
// far away for some people (a phone in Brazil, a server in Germany), and asking it before each
// page would add a whole round trip to every tap.
import type { QueryClient } from "@tanstack/react-query";

import {
  keepForOffline,
  keptForOffline,
  openOfflineCache,
  openSavedCopy,
} from "@/lib/offline-cache.ts";

import { ViewerUnavailableError, fetchViewer, type Viewer } from "./auth.api.ts";

/** Who the app takes to be signed in, and where that came from */
export type SignedIn = {
  viewer: Viewer;
  /** The API couldn't be reached: the app is open from the copy on the device */
  offline: boolean;
  /**
   * Taken from the copy on the device when the app opened, while the API is asked. Pages show
   * what's on the device until the answer comes, a moment later.
   */
  unconfirmed: boolean;
};

// The last answer, so the next page can open straight away while it's checked again
let known: SignedIn | null = null;
// When the API last gave it (performance.now()), so quick page changes don't each ask again
let answeredAt = -Infinity;

// An answer from the API this recent isn't checked again when the next page opens
const RECENT = Temporal.Duration.from({ seconds: 5 });
// The question to the API on its way, which pages opened meanwhile share
let asking: Promise<SignedIn> | null = null;
// The newest question's number. An older one answering late gives way to it, so an answer from
// before someone left the household or ended the demo can't overwrite the one after.
let latest = 0;
// Told when a check in the background answers differently from what pages were shown
const listeners = new Set<() => void>();
// An answer that differed before anyone was listening (while the app was opening)
let changedUnheard = false;

/**
 * Who is signed in, for the page about to open.
 *
 * With `wait`, or when nothing is known yet about someone in a household, the API is asked and
 * its answer awaited: the sign-in, onboarding and join pages follow actions that change who is
 * signed in (joining, leaving, signing out, the demo), so they need the API's word.
 *
 * Otherwise the last answer is used straight away (when the app opens, the one saved on the
 * device) and the API is asked again in the background. When its answer differs, because
 * someone was signed out or removed from the household meanwhile, or the connection dropped or
 * came back, `onSignedInChange` listeners hear of it, and the router loads the pages again.
 *
 * Throws ViewerUnavailableError when the API can't be reached and nothing is saved to open from.
 */
export async function whoIsSignedIn(
  queryClient: QueryClient,
  { wait }: { wait: boolean },
): Promise<SignedIn> {
  const shown = known ?? (await savedOnDevice(queryClient));
  // A question already on its way may have left before what changed who is signed in (leaving,
  // ending the demo), so a page that waits asks afresh
  if (wait || !shown?.viewer.household) return ask(queryClient, { fresh: true });
  if (shown.offline || performance.now() - answeredAt > RECENT.total("milliseconds")) {
    void askInBackground(queryClient, shown);
  }
  return shown;
}

/** Calls `listener` whenever a check in the background changes who is signed in, or how */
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
    // The API answered, but not with who is signed in (an unreachable API opens from the device
    // in askApi instead). Pages already confirmed stay as they are until the next page change
    // asks again. Pages opened from the device can't wait for the whole household and the held
    // changes forever, so they carry on as offline, which asks again once online, on reopening,
    // and every 30 seconds.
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

/**
 * Asks the API who is signed in, and brings back their lists and waiting changes from the device.
 * When the API can't be reached, the app opens from the copy on the device instead (`offline`),
 * as the person who was signed in when it was saved, if they were in a household. Without such a
 * copy the error stands, and the app says it can't reach taskhold.
 */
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
  // Someone else, or nobody, drops what was saved for the last person
  await openOfflineCache(queryClient, viewer.user?.id ?? null);
  if (viewer.user) keepForOffline(queryClient, "viewer", viewer);
  known = { viewer, offline: false, unconfirmed: false };
  answeredAt = performance.now();
  return known;
}

/** What a newer question answered, or will: an older one answering late gives way to it */
function newerAnswer(queryClient: QueryClient): Promise<SignedIn> {
  if (asking) return asking;
  return known ? Promise.resolve(known) : ask(queryClient, { fresh: false });
}

/**
 * The person the copy on the device was saved for, if they were in a household, without asking
 * the API. Their waiting changes stay held back until the API answers.
 */
async function savedOnDevice(queryClient: QueryClient): Promise<SignedIn | null> {
  await openSavedCopy(queryClient);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- kept by askApi, from fetchViewer
  const kept = keptForOffline(queryClient, "viewer") as Viewer | undefined;
  if (!kept?.user || !kept.household) return null;
  // A copy saved before the demo existed has no `demo`; it can't have been a demo either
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
