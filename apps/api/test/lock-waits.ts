// Tests of what waits for what: Postgres says when a query is waiting on someone's lock, so a test
// doesn't have to guess how long that takes.
import { sql } from "drizzle-orm";
import { expect, vi } from "vitest";

import { db, type Transaction } from "../src/db/db.ts";

/** Which database connection a transaction runs on, to pass to `someoneWaitsFor` */
export async function connectionOf(tx: Transaction): Promise<number> {
  const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
  const pid = rows[0]?.pid;
  if (pid === undefined) throw new Error("Postgres didn't name the connection");
  return pid;
}

/** Resolves once one other connection is waiting for a lock this one holds */
export async function someoneWaitsFor(connection: number): Promise<void> {
  await vi.waitFor(
    async () => {
      const waiting = await db.execute<{ pid: number }>(
        sql`select pid from pg_stat_activity where ${connection}::int = any(pg_blocking_pids(pid))`,
      );
      expect(waiting.rows).toHaveLength(1);
    },
    { timeout: 4_000, interval: 5 },
  );
}
