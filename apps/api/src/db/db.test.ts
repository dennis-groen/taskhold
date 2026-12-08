import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db, pool } from "./db.ts";

afterAll(() => pool.end());

async function setting(name: string) {
  const { rows } = await db.execute<{ value: string }>(
    sql`select current_setting(${name}) as value`,
  );
  return rows[0]?.value;
}

describe("database connections", () => {
  it("time out stuck statements and idle transactions", async () => {
    expect(await setting("statement_timeout")).toBe("10s");
    expect(await setting("idle_in_transaction_session_timeout")).toBe("10s");
  });
});
