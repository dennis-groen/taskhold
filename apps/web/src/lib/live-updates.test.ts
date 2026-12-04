import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isLive, startLiveUpdates, type LiveStream } from "./live-updates.ts";

/** A stream the test drives: what the server sends, the connection failing, the server closing it */
class FakeStream implements LiveStream {
  closed = false;
  private messageListeners: ((data: string) => void)[] = [];
  private errorListeners: (() => void)[] = [];

  onMessage(listener: (data: string) => void) {
    this.messageListeners.push(listener);
  }
  onError(listener: () => void) {
    this.errorListeners.push(listener);
  }
  isClosed() {
    return this.closed;
  }
  close() {
    this.closed = true;
  }

  send(data: string) {
    for (const listener of this.messageListeners) listener(data);
  }
  /** The connection dropped; the browser keeps trying by itself */
  lose() {
    for (const listener of this.errorListeners) listener();
  }
  /** The server refused it (say 401), so the browser gave up */
  refuse() {
    this.closed = true;
    for (const listener of this.errorListeners) listener();
  }
}

let stop: (() => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  stop?.();
  stop = undefined;
  vi.useRealTimers();
});

function start() {
  const queryClient = new QueryClient();
  const refetch = vi.spyOn(queryClient, "invalidateQueries");
  const reloadRouteData = vi.fn<() => void>();
  const streams: FakeStream[] = [];
  const openStream = vi.fn((_url: string) => {
    const stream = new FakeStream();
    streams.push(stream);
    return stream;
  });
  stop = startLiveUpdates({ queryClient, reloadRouteData, openStream });
  return {
    queryClient,
    refetch,
    reloadRouteData,
    openStream,
    streams,
    stream: () => {
      const latest = streams.at(-1);
      if (!latest) throw new Error("No stream was opened");
      return latest;
    },
  };
}

/** Everything refetched: one call that isn't limited to an area */
function refetchedEverything(refetch: ReturnType<typeof start>["refetch"]) {
  return refetch.mock.calls.some(([filters]) => filters !== undefined && "predicate" in filters);
}

describe("startLiveUpdates", () => {
  it("opens the stream and is live only once it's ready", () => {
    const { openStream, stream } = start();

    expect(openStream).toHaveBeenCalledExactlyOnceWith("/api/live");
    expect(isLive()).toBe(false);
    stream().send("ready");
    expect(isLive()).toBe(true);
  });

  it("refetches only the area a change was in", () => {
    const { refetch, reloadRouteData, stream } = start();
    stream().send("ready");

    stream().send("chores");

    expect(refetch).toHaveBeenCalledExactlyOnceWith({ queryKey: ["chores"] });
    expect(reloadRouteData).not.toHaveBeenCalled();
  });

  it("leaves an area alone while the person's own change there is still being saved", () => {
    const { queryClient, refetch, stream } = start();
    stream().send("ready");
    void queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: ["shopping", "change", "tick"],
        mutationFn: () => new Promise(() => {}),
      })
      .execute(undefined);

    stream().send("shopping");

    expect(refetch).not.toHaveBeenCalled();
  });

  it("reloads route data and everything when the household changed", () => {
    const { refetch, reloadRouteData, stream } = start();
    stream().send("ready");

    stream().send("household");

    expect(reloadRouteData).toHaveBeenCalledOnce();
    expect(refetchedEverything(refetch)).toBe(true);
  });

  it("stops being live and refetches everything when a live stream is lost", () => {
    const { refetch, reloadRouteData, stream } = start();
    stream().send("ready");
    // Polling queries read isLive while they refetch, so it must be false by then
    refetch.mockImplementation(() => {
      expect(isLive()).toBe(false);
      return Promise.resolve();
    });

    stream().lose();

    expect(isLive()).toBe(false);
    expect(refetchedEverything(refetch)).toBe(true);
    expect(reloadRouteData).not.toHaveBeenCalled();
  });

  it("does nothing when a stream that never got ready is lost", () => {
    const { refetch, stream } = start();

    stream().lose();

    expect(isLive()).toBe(false);
    expect(refetch).not.toHaveBeenCalled();
  });

  it("catches up after a reconnect, but not on the first connection", () => {
    const { refetch, reloadRouteData, stream } = start();
    stream().send("ready");
    expect(reloadRouteData).not.toHaveBeenCalled();
    expect(refetch).not.toHaveBeenCalled();

    stream().lose();
    refetch.mockClear();
    stream().send("ready");

    expect(isLive()).toBe(true);
    expect(reloadRouteData).toHaveBeenCalledOnce();
    expect(refetchedEverything(refetch)).toBe(true);
  });

  it("catches up when the server says changes may have been missed", () => {
    const { refetch, reloadRouteData, stream } = start();
    stream().send("ready");

    stream().send("resync");

    expect(reloadRouteData).toHaveBeenCalledOnce();
    expect(refetchedEverything(refetch)).toBe(true);
  });

  it("opens a new stream 30 seconds after the server closed it", () => {
    const { openStream, reloadRouteData, stream } = start();
    stream().send("ready");
    stream().refuse();

    vi.advanceTimersByTime(29_999);
    expect(openStream).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1);
    expect(openStream).toHaveBeenCalledTimes(2);

    stream().send("ready");
    expect(isLive()).toBe(true);
    expect(reloadRouteData).toHaveBeenCalledOnce();
  });

  it("doesn't reopen on its own while the browser is still reconnecting", () => {
    const { openStream, stream } = start();
    stream().send("ready");
    stream().lose();

    vi.advanceTimersByTime(60_000);

    expect(openStream).toHaveBeenCalledOnce();
  });

  it("stops: closes the stream, cancels a retry and is no longer live", () => {
    const { openStream, stream } = start();
    stream().send("ready");
    stream().refuse();
    const first = stream();
    first.closed = false;

    stop?.();
    stop = undefined;
    vi.advanceTimersByTime(60_000);

    expect(first.closed).toBe(true);
    expect(openStream).toHaveBeenCalledOnce();
    expect(isLive()).toBe(false);
  });

  it("ignores messages it doesn't know", () => {
    const { refetch, reloadRouteData, stream } = start();
    stream().send("ready");

    stream().send("weather");
    stream().send("down");

    expect(refetch).not.toHaveBeenCalled();
    expect(reloadRouteData).not.toHaveBeenCalled();
    expect(isLive()).toBe(true);
  });
});
