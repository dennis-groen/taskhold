import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import { env } from "../env.ts";
import { logger } from "../lib/logger.ts";
import { countQuery, describeError } from "../lib/wide-event.ts";
import { relations } from "./relations.ts";

export const connectionOptions = {
  connectionString: env.DATABASE_URL,
  connectionTimeoutMillis: 5_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 1_000,
};

export const pool = new Pool({
  ...connectionOptions,
  statement_timeout: 10_000,
  idle_in_transaction_session_timeout: 10_000,
  options: "-c TimeZone=UTC",
  idleTimeoutMillis: 0,
});

pool.on("error", (err) => {
  logger.error({ error: describeError(err) }, "Idle database connection failed");
});

export const db = drizzle({ client: pool, relations, logger: { logQuery: countQuery } });

type Database = typeof db;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type Executor = Database | Transaction;

export const noTransaction: Executor = db;

export function transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(work);
}
