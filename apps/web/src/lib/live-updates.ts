import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { TOPICS, type Topic } from "@taskhold/api/live-topics";
import { useEffect, useRef } from "react";

import { refetchArea, refetchEverything } from "./offline-changes.ts";

export type LiveStream = {
  onMessage(listener: (data: string) => void): void;
  onError(listener: () => void): void;
  isClosed(): boolean;
  close(): void;
};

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

type StreamMessage = Topic | "resync";
const STREAM_MESSAGES: readonly StreamMessage[] = [...TOPICS, "resync"];

const RETRY_AFTER_REFUSAL = Temporal.Duration.from({ seconds: 30 });

let live = false;

export function isLive(): boolean {
  return live;
}

export function startLiveUpdates({
  queryClient,
  reloadRouteData,
  openStream = browserLiveStream,
}: {
  queryClient: QueryClient;
  reloadRouteData: () => void;
  openStream?: (url: string) => LiveStream;
}): () => void {
  let stream: LiveStream | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let connectedBefore = false;

  function catchUp() {
    reloadRouteData();
    refetchEverything(queryClient);
  }

  function connect() {
    const current = openStream("/api/live");
    stream = current;
    current.onMessage((data) => {
      if (data === "ready") {
        live = true;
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
        live = false;
        refetchEverything(queryClient);
      }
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
