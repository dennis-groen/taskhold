import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { env } from "../env.ts";
import { logger } from "../lib/logger.ts";
import { countQuery, describeError } from "../lib/wide-event.ts";
import { relations } from "./relations.ts";

// Nothing the app does takes more than a few milliseconds, so anything slower is stuck. Without
// limits, a stuck query or a transaction left open would hold its connection (and row locks)
// forever, and once all 10 connections are held every request waits.
export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  // Waiting for a free connection, or for Postgres to accept one
  connectionTimeoutMillis: 5_000,
  // Postgres cancels any single statement after this, including one waiting on a row lock
  statement_timeout: 10_000,
  // Postgres ends a session that sits in an open transaction without sending anything
  idle_in_transaction_session_timeout: 10_000,
  // Timestamps are stored without time zone and read as UTC (see columns.ts), and `now()` defaults
  // are written in the session's time zone. Pinning it here keeps both on one clock whatever the
  // server or database default is; otherwise e.g. the invite guess budget never fills up.
  options: "-c TimeZone=UTC",
  // Keep idle connections open. By default the pool closes them after 10 seconds, so the first
  // person to open the app after a quiet spell waits for up to 10 new ones.
  idleTimeoutMillis: 0,
  // An idle connection can be dropped without a word (a firewall, a lost host), and a query sent on
  // it hangs. Probing one after a second of silence finds that out about 11 seconds after the drop:
  // Node sends 10 probes a second apart. Without the delay Linux waits two hours to start.
  keepAlive: true,
  keepAliveInitialDelayMillis: 1_000,
});

// An idle connection can fail (Postgres restarted, network dropped). Without a listener that's an
// unhandled 'error' event and the process crashes; with one, the pool replaces the connection.
pool.on("error", (err) => {
  logger.error({ error: describeError(err) }, "Idle database connection failed");
});

// Counts queries per request for the wide event. Query text and parameters aren't logged.
export const db = drizzle({ client: pool, relations, logger: { logQuery: countQuery } });

type Database = typeof db;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Anything that can run queries. Repo functions take one so services can pass a transaction. */
export type Executor = Database | Transaction;

/** Runs `work` in one database transaction; throwing inside rolls everything back. */
export function transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(work);
}
