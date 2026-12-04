// Live updates: the API's server-sent events stream (/api/live) says which part of the app another
// member (or another of your devices) just changed, and the app refetches it. While the stream is
// down, pages fall back to polling (see isLive).
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { TOPICS, type Topic } from "@taskhold/api/live-topics";
import { useEffect, useRef } from "react";

import { refetchArea, refetchEverything } from "./offline-changes.ts";

/** The connection to /api/live: the browser's EventSource, or a fake in tests */
export type LiveStream = {
  onMessage(listener: (data: string) => void): void;
  onError(listener: () => void): void;
  /** Whether the browser gave up reconnecting by itself */
  isClosed(): boolean;
  close(): void;
};

/** A live stream through the browser's EventSource */
export function browserLiveStream(url: string): LiveStream {
  const source = new EventSource(url);
  return {
    onMessage: (listener) =>
      source.addEventListener("message", (event: MessageEvent<string>) => listener(event.data)),
    onError: (listener) => source.addEventListener("error", listener),
    isClosed: () => source.readyState === EventSource.CLOSED,
    close: () => source.close(),
  };
}

// What the server sends: a topic that changed, or "resync" when changes may have been missed
type StreamMessage = Topic | "resync";
const STREAM_MESSAGES: readonly StreamMessage[] = [...TOPICS, "resync"];

// The browser gives up on a stream the server refused (e.g. 401 after the session expired)
const RETRY_AFTER_REFUSAL = Temporal.Duration.from({ seconds: 30 });

let live = false;

/** Whether changes arrive by themselves right now. Polling queries skip their interval while true. */
export function isLive(): boolean {
  return live;
}

/**
 * Keeps a live stream open and refetches whatever another member, or another of the person's
 * devices, just changed. Returns `stop`.
 */
export function startLiveUpdates({
  queryClient,
  reloadRouteData,
  openStream = browserLiveStream,
}: {
  queryClient: QueryClient;
  /** Reloads what the routes loaded (who's signed in, the household) */
  reloadRouteData: () => void;
  openStream?: (url: string) => LiveStream;
}): () => void {
  let stream: LiveStream | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let connectedBefore = false;

  function catchUp() {
    // Members, the invite code, or whether the person is still in this household at all. Chores
    // show assignees, so everything else follows.
    reloadRouteData();
    refetchEverything(queryClient);
  }

  function connect() {
    const current = openStream("/api/live");
    stream = current;
    current.onMessage((data) => {
      if (data === "ready") {
        live = true;
        // The first connection comes with freshly loaded pages; after that, catch up
        if (connectedBefore) catchUp();
        connectedBefore = true;
        return;
      }
      const message = STREAM_MESSAGES.find((candidate) => candidate === data);
      if (message === "household" || message === "resync") catchUp();
      else if (message) refetchArea(queryClient, message);
    });
    current.onError(() => {
      if (live) {
        // Not live first, so the refetched queries pick their polling interval back up. Usually
        // the connection itself is gone (a phone waking up, a train tunnel), so this is no time
        // to reload anything that can't fail quietly: a refetch that fails keeps what's on screen.
        live = false;
        refetchEverything(queryClient);
      }
      // Reconnecting is the browser's job, unless it gave up
      if (current.isClosed()) {
        retry = setTimeout(connect, RETRY_AFTER_REFUSAL.total("milliseconds"));
      }
    });
  }

  connect();
  return () => {
    clearTimeout(retry);
    stream?.close();
    live = false;
  };
}

/**
 * Keeps live updates running while mounted. A new `reloadRouteData` is picked up without reopening
 * the stream, which would lose the catch-up after a reconnect.
 */
export function useLiveUpdates(reloadRouteData: () => void) {
  const queryClient = useQueryClient();
  const reload = useRef(reloadRouteData);
  useEffect(() => {
    reload.current = reloadRouteData;
  });
  useEffect(
    () => startLiveUpdates({ queryClient, reloadRouteData: () => reload.current() }),
    [queryClient],
  );
}
