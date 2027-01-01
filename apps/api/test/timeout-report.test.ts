import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { pool, transaction } from "../src/db/db.ts";
import { takeTurns } from "../src/db/take-turns.ts";
import { deferred } from "./deferred.ts";
import { connectionOf, someoneWaitsFor } from "./lock-waits.ts";
import { databaseReport } from "./timeout-report.ts";

afterAll(() => pool.end());

describe("the report a timed-out test gets", () => {
  it("says which query waits, and what the connection holding it up is doing", async () => {
    const held = deferred<number>();
    const letGo = deferred();
    const holding = transaction(async (tx) => {
      await takeTurns("timeout-report", tx);
      held.resolve(await connectionOf(tx));
      await letGo.promise;
    });
    const holder = await held.promise;
    const waiting = transaction(async (tx) => {
      const waiter = await connectionOf(tx);
      await takeTurns("timeout-report", tx);
      return waiter;
    });
    await someoneWaitsFor(holder);

    const report = await databaseReport();
    letGo.resolve();
    await holding;
    const waiter = await waiting;

    expect(report).toMatch(
      /: 2 in use, \d+ idle, 0 still opening\. Requests waiting for one: 0\.\n/,
    );
    expect(report).toMatch(
      new RegExp(
        `- connection ${waiter} has been running a query for .* s, waiting for Lock advisory, blocked by ${holder}: select pg_advisory_xact_lock`,
      ),
    );
    expect(report).toMatch(
      new RegExp(`- connection ${holder} is idle in transaction, and finished its last query`),
    );
  });

  it("says when no connection is in use, so the database isn't what the test waits for", async () => {
    await transaction((tx) => tx.execute(sql`select 1`));
    expect(await databaseReport()).toMatch(
      /: 0 in use, \d+ idle, 0 still opening\. Requests waiting for one: 0\.$/,
    );
  });

  it("counts a connection that's still opening", async () => {
    const opened = pool.totalCount;
    const connecting = Promise.all(Array.from({ length: opened + 2 }, () => pool.connect()));
    await new Promise((resolve) => setImmediate(resolve));
    const report = databaseReport();
    for (const client of await connecting) client.release();
    expect(await report).toContain(`${opened} in use, 0 idle, 2 still opening`);
  });
});
