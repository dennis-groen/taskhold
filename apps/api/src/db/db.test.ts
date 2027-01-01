import { sql } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { env } from "../env.ts";
import { db, pool } from "./db.ts";

afterEach(() => {
  vi.useRealTimers();
});
afterAll(() => pool.end());

async function setting(name: string) {
  const { rows } = await db.execute<{ value: string }>(
    sql`select current_setting(${name}) as value`,
  );
  return rows[0]?.value;
}

async function backendPid() {
  const { rows } = await db.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
  return rows[0]?.pid;
}

describe("database connections", () => {
  it("time out stuck statements and idle transactions", async () => {
    expect(await setting("statement_timeout")).toBe("10s");
    expect(await setting("idle_in_transaction_session_timeout")).toBe("10s");
  });

  it("stay open through a quiet spell", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const pid = await backendPid();

    vi.advanceTimersByTime(60 * 60 * 1000);

    expect(await backendPid()).toBe(pid);
  });

  it("are probed after a second of silence, so one that was silently dropped is noticed", () => {
    expect(pool.options).toMatchObject({ keepAlive: true, keepAliveInitialDelayMillis: 1_000 });
  });

  it("are replaced when Postgres closes them while idle", async () => {
    const clients = await Promise.all([pool.connect(), pool.connect()]);
    const pids = await Promise.all(
      clients.map(async (client) => {
        const { rows } = await client.query<{ pid: number }>("select pg_backend_pid() as pid");
        return rows[0]?.pid;
      }),
    );
    for (const client of clients) client.release();

    const admin = new Client({ connectionString: env.DATABASE_URL });
    await admin.connect();
    try {
      await admin.query("select pg_terminate_backend(pid) from unnest($1::int[]) as pid", [pids]);
    } finally {
      await admin.end();
    }
    await vi.waitFor(() => expect(pool.totalCount).toBe(0));

    expect(pids).not.toContain(await backendPid());
  });
});

describe("foreign keys", () => {
  it("each have an index, so deleting what they point at doesn't read the whole table", async () => {
    const { rows } = await db.execute<{ column: string }>(sql`
      select conrelid::regclass || '.' || attname as column
      from pg_constraint
      join pg_attribute on attrelid = conrelid and attnum = conkey[1]
      where contype = 'f' and connamespace = 'public'::regnamespace and not exists (
        select from pg_index
        where indrelid = conrelid and indkey[0] = conkey[1] and indpred is null
      )
      order by 1
    `);

    expect(rows.map(({ column }) => column)).toEqual([]);
  });
});
