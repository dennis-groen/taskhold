import type { LiveStream } from "@taskhold/core/lib/live-updates.ts";

type Connect = (path: string, init?: RequestInit) => Promise<Response>;
export type FollowFront = (listener: (inFront: boolean) => void) => () => void;

const RECONNECT_AFTER = Temporal.Duration.from({ seconds: 3 });
const SILENT_FOR = Temporal.Duration.from({ seconds: 60 });

const nobodyListens = () => {};

export function phoneLiveStream(
  path: string,
  { fetch, onFrontChange }: { fetch: Connect; onFrontChange: FollowFront },
): LiveStream {
  let tell: (data: string) => void = nobodyListens;
  let fail: () => void = nobodyListens;
  let closed = false;
  let connection: AbortController | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;

  function connect() {
    clearTimeout(retry);
    const current = new AbortController();
    connection = current;
    void follow(path, { fetch, signal: current.signal, tell: (data) => tell(data) }).then(
      (ended) => {
        if (connection !== current) return;
        letGo();
        if (ended === "refused") close();
        else retry = setTimeout(connect, RECONNECT_AFTER.total("milliseconds"));
        fail();
      },
    );
  }

  function letGo() {
    clearTimeout(retry);
    connection?.abort();
    connection = null;
  }

  function close() {
    closed = true;
    letGo();
    stopFollowingFront();
  }

  const stopFollowingFront = onFrontChange((inFront) => {
    if (!inFront) letGo();
    else if (!connection) connect();
  });
  connect();

  return {
    onMessage: (listener) => {
      tell = listener;
    },
    onError: (listener) => {
      fail = listener;
    },
    isClosed: () => closed,
    close,
  };
}

async function follow(
  path: string,
  { fetch, signal, tell }: { fetch: Connect; signal: AbortSignal; tell: (data: string) => void },
): Promise<"refused" | "dropped"> {
  const silence = new AbortController();
  const stop = () => silence.abort();
  signal.addEventListener("abort", stop);
  let watchdog = setTimeout(stop, SILENT_FOR.total("milliseconds"));
  try {
    const response = await fetch(path, {
      headers: { accept: "text/event-stream" },
      signal: silence.signal,
    });
    if (!response.ok || !response.body) return "refused";
    const body: ReadableStream<Uint8Array> = response.body;
    const reader: ReadableStreamDefaultReader<Uint8Array> = body.getReader();
    const read = eventReader(tell);
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      clearTimeout(watchdog);
      watchdog = setTimeout(stop, SILENT_FOR.total("milliseconds"));
      read(part.value);
    }
    return "dropped";
  } catch {
    return "dropped";
  } finally {
    clearTimeout(watchdog);
    signal.removeEventListener("abort", stop);
  }
}

function eventReader(tell: (data: string) => void): (bytes: Uint8Array) => void {
  const decoder = new TextDecoder();
  let text = "";
  return (bytes) => {
    const events = (text + decoder.decode(bytes, { stream: true }))
      .replaceAll("\r\n", "\n")
      .split("\n\n");
    text = events.pop() ?? "";
    for (const event of events) {
      const data = dataOf(event);
      if (data !== null) tell(data);
    }
  };
}

function dataOf(event: string): string | null {
  const lines = event
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice("data:".length).trimStart());
  return lines.length > 0 ? lines.join("\n") : null;
}
