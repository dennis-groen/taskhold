import type { LiveStream } from "@taskhold/core/lib/live-updates.ts";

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
