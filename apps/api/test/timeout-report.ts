import { Client, type PoolClient } from "pg";
import type { TestContext } from "vitest";

import { pool } from "../src/db/db.ts";
import { env } from "../src/env.ts";

const ANSWER_WITHIN = Temporal.Duration.from({ seconds: 2 }).total("milliseconds");
const QUERY_SHOWN = 300;

type Connection = {
  pid: number;
  state: string | null;
  waitingFor: string | null;
  blockers: number[];
  seconds: number;
  query: string;
};

const inUse = new Set<PoolClient>();
pool.on("acquire", (client) => inUse.add(client));
pool.on("release", (_, client) => inUse.delete(client));
pool.on("remove", (client) => inUse.delete(client));

class TimeoutReport extends Error {
  override name = "When it timed out";
}

export async function reportTimeout({ task, signal }: TestContext): Promise<void> {
  if (!signal.aborted) return;
  if (!task.result?.errors?.some(({ message }) => message.includes("timed out"))) return;
  throw new TimeoutReport(await databaseReport());
}

export async function databaseReport(): Promise<string> {
  const opening = pool.totalCount - pool.idleCount - inUse.size;
  const summary = `This file's database connections: ${inUse.size} in use, ${pool.idleCount} idle, ${opening} still opening. Requests waiting for one: ${pool.waitingCount}.`;
  const ours = [...inUse].flatMap(pidOf);
  try {
    const connections = await findConnections(ours);
    const lines = connections.map(
      (connection) =>
        `- ${ours.includes(connection.pid) ? "" : "someone else's "}connection ${connection.pid} ${describe(connection)}`,
    );
    return [summary, ...lines].join("\n");
  } catch (err) {
    return `${summary}\nPostgres didn't answer a new connection either: ${String(err)}`;
  }
}

function pidOf(client: PoolClient): number[] {
  return "processID" in client && typeof client.processID === "number" ? [client.processID] : [];
}

async function findConnections(pids: number[]): Promise<Connection[]> {
  const client = new Client({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: ANSWER_WITHIN,
    query_timeout: ANSWER_WITHIN,
  });
  client.on("error", () => {});
  try {
    await client.connect();
    const { rows } = await client.query<Connection>(
      `with recursive involved (pid) as (
         select unnest($1::int[])
         union
         select unnest(pg_blocking_pids(pid)) from involved
       )
       select
         pid,
         state,
         wait_event_type || ' ' || wait_event as "waitingFor",
         pg_blocking_pids(pid) as blockers,
         round(extract(epoch from clock_timestamp() - state_change), 1)::float as seconds,
         regexp_replace(query, '\\s+', ' ', 'g') as query
       from involved
       left join pg_stat_activity using (pid)`,
      [pids],
    );
    return rows;
  } finally {
    void client.end().catch(() => {});
  }
}

function describe({ state, waitingFor, blockers, seconds, query }: Connection): string {
  if (state === null) return "is gone: Postgres has closed it";
  if (query === "") return `is ${state}, and hasn't run a query`;
  const shown = query.length > QUERY_SHOWN ? `${query.slice(0, QUERY_SHOWN)}…` : query;
  if (state !== "active")
    return `is ${state}, and finished its last query ${seconds} s ago: ${shown}`;
  const waits = waitingFor ? `, waiting for ${waitingFor}` : "";
  const blocked = blockers.length > 0 ? `, blocked by ${blockers.join(" and ")}` : "";
  return `has been running a query for ${seconds} s${waits}${blocked}: ${shown}`;
}
