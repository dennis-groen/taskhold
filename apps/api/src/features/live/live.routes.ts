import { streamSSE } from "hono/streaming";

import { protectedRouter } from "../auth/auth.middleware.ts";
import * as liveService from "./live.service.ts";

const PING_INTERVAL = Temporal.Duration.from({ seconds: 25 });
const MAX_LIFETIME = Temporal.Duration.from({ minutes: 15 });
const RECONNECT_DELAY = Temporal.Duration.from({ seconds: 3 });

export const liveRoutes = protectedRouter().get("/", async (c) => {
  const userId = c.get("user").id;
  let closed = false;
  let emit: ((message: string) => void) | null = null;
  const pending: string[] = [];
  let end = () => {
    closed = true;
  };

  const stop = await liveService.followChanges(userId, {
    send: (message) => {
      if (emit) emit(message);
      else pending.push(message);
    },
    close: () => end(),
  });

  return streamSSE(c, async (stream) => {
    const ended = new Promise<void>((resolve) => {
      end = () => {
        closed = true;
        resolve();
      };
      if (closed) resolve();
    });
    stream.onAbort(() => end());
    emit = (message) => void stream.writeSSE({ data: message }).catch(end);

    const ping = setInterval(
      () => void stream.write(": ping\n\n").catch(end),
      PING_INTERVAL.total("milliseconds"),
    );
    const lifetime = setTimeout(() => end(), MAX_LIFETIME.total("milliseconds"));
    try {
      if (closed) return;
      await stream.writeSSE({ data: "ready", retry: RECONNECT_DELAY.total("milliseconds") });
      for (const message of pending.splice(0)) emit(message);
      await ended;
    } finally {
      clearInterval(ping);
      clearTimeout(lifetime);
      stop();
    }
  });
});
