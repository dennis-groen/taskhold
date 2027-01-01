import { sql } from "drizzle-orm";

import type { Transaction } from "./db.ts";

export async function takeTurns(key: string, tx: Transaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}
