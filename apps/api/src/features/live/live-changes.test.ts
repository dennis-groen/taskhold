import { once } from "node:events";
import { createServer, type Socket } from "node:net";

import { afterEach, describe, expect, it, vi } from "vitest";

const cleanups: (() => unknown)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});

async function databaseThatNeverAnswers() {
  const connections: Socket[] = [];
  const server = createServer((socket) => {
    connections.push(socket);
    socket.on("error", () => {});
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  cleanups.push(() => {
    for (const connection of connections) connection.destroy();
    server.close();
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("The server has no port");
  return { url: `postgres://taskhold@127.0.0.1:${address.port}/taskhold_test`, connections };
}

describe("listening for changes", () => {
  it("gives up on a database that never answers, then tries again", async () => {
    const database = await databaseThatNeverAnswers();
    vi.stubEnv("DATABASE_URL", database.url);
    cleanups.push(() => vi.unstubAllEnvs());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    cleanups.push(() => vi.useRealTimers());
    const { stopFeed, watch } = await import("./live-changes.ts");
    cleanups.push(stopFeed);

    const watching = watch(() => {});
    await vi.waitFor(() => expect(database.connections).toHaveLength(1));
    vi.advanceTimersByTime(5_000);
    await watching;
    vi.advanceTimersByTime(2_000);

    await vi.waitFor(() => expect(database.connections).toHaveLength(2));
  });
});
