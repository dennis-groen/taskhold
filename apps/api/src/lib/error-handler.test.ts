import { afterEach, expect, it } from "vitest";

import { app } from "../app.ts";
import { pool } from "../db/db.ts";
import { signUp } from "../../test/harness.ts";

const { connectionString } = pool.options;

afterEach(() => {
  pool.options.connectionString = connectionString;
});

it("answers 503 while the database is down, so phones keep their changes and send them again", async () => {
  const person = await signUp();
  // New connections go to a port nothing listens on, and the open one is closed
  pool.options.connectionString = "postgres://nobody@127.0.0.1:1/nothing";
  (await pool.connect()).release(true);

  const response = await app.request("/api/todos", { headers: { cookie: person.cookie } });
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ error: { code: "UNAVAILABLE" } });
});
