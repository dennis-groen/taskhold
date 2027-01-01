import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import type { LiveStream } from "@taskhold/core/lib/live-updates.ts";

import { phoneLiveStream } from "./phone-live-stream.ts";

type Connection = {
  say: (text: string) => void;
  drop: () => void;
  signal: AbortSignal | null | undefined;
};

const encode = new TextEncoder();
const settle = () => jest.advanceTimersByTimeAsync(0);

let connections: Connection[];
let answers: (() => Promise<Response>)[];
let front: (inFront: boolean) => void;
let stream: LiveStream;
let heard: string[];
let errors: number;

function streaming(signal: Connection["signal"]): Response {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start: (made) => {
      controller = made;
    },
  });
  signal?.addEventListener("abort", () => controller?.error(new Error("aborted")));
  connections.push({
    say: (text) => controller?.enqueue(encode.encode(text)),
    drop: () => controller?.close(),
    signal,
  });
  const response = new Response(null, { headers: { "content-type": "text/event-stream" } });
  return Object.defineProperty(response, "body", { value: body });
}

async function open() {
  stream = phoneLiveStream("/api/live", {
    fetch: (_path, init) => answers.shift()?.() ?? Promise.resolve(streaming(init?.signal)),
    onFrontChange: (listener) => {
      front = listener;
      return () => {
        front = () => {};
      };
    },
  });
  stream.onMessage((data) => heard.push(data));
  stream.onError(() => {
    errors += 1;
  });
  await settle();
}

beforeEach(() => {
  jest.useFakeTimers();
  connections = [];
  answers = [];
  heard = [];
  errors = 0;
});

afterEach(() => {
  stream.close();
  jest.useRealTimers();
});

const offline = () => Promise.reject(new TypeError("Couldn't reach taskhold"));

describe("live updates on a phone", () => {
  it("hands over each message, however the network splits them, and skips pings", async () => {
    await open();

    connections[0]?.say("data: rea");
    connections[0]?.say("dy\nretry: 3000\n\n: ping\n\ndata: shopping\r\n\r\ndata: cho");
    await settle();

    expect(heard).toEqual(["ready", "shopping"]);
    expect(errors).toBe(0);
  });

  it("reports a dropped connection and connects again after a few seconds", async () => {
    await open();
    connections[0]?.say("data: ready\n\n");
    connections[0]?.drop();
    await settle();

    expect(errors).toBe(1);
    expect(stream.isClosed()).toBe(false);
    await jest.advanceTimersByTimeAsync(2_999);
    expect(connections).toHaveLength(1);
    await jest.advanceTimersByTimeAsync(1);
    connections[1]?.say("data: ready\n\n");
    await settle();

    expect(heard).toEqual(["ready", "ready"]);
  });

  it("keeps trying while there's no connection", async () => {
    answers = [offline, offline];
    await open();

    await jest.advanceTimersByTimeAsync(6_000);

    expect(errors).toBe(2);
    expect(connections).toHaveLength(1);
  });

  it.each([401, 500])("closes when the API refuses it with %s", async (status) => {
    answers = [() => Promise.resolve(new Response("{}", { status }))];
    await open();

    expect(stream.isClosed()).toBe(true);
    expect(errors).toBe(1);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(connections).toHaveLength(0);
  });

  it("gives up on a connection that has gone silent, pings included", async () => {
    await open();
    for (let ping = 0; ping < 4; ping += 1) {
      await jest.advanceTimersByTimeAsync(25_000);
      connections[0]?.say(": ping\n\n");
      await settle();
    }
    expect(errors).toBe(0);

    await jest.advanceTimersByTimeAsync(60_000);

    expect(errors).toBe(1);
    expect(connections[0]?.signal?.aborted).toBe(true);
    await jest.advanceTimersByTimeAsync(3_000);
    expect(connections).toHaveLength(2);
  });

  it("lets go in the background, and connects at once when the app is back in front", async () => {
    await open();

    front(false);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(connections[0]?.signal?.aborted).toBe(true);
    expect(connections).toHaveLength(1);
    expect(errors).toBe(0);

    front(true);
    front(true);
    await settle();
    expect(connections).toHaveLength(2);
  });

  it("stays closed once it's closed", async () => {
    await open();

    stream.close();
    front(true);
    await jest.advanceTimersByTimeAsync(60_000);

    expect(connections[0]?.signal?.aborted).toBe(true);
    expect(connections).toHaveLength(1);
    expect(errors).toBe(0);
  });
});
