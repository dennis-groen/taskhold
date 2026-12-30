import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, Pool } from "pg";
import type { TestProject } from "vitest/node";

export async function setup(project: TestProject) {
  const url = new URL(String(project.config.env.DATABASE_URL));
  const database = url.pathname.slice(1);
  if (!database.endsWith("_test")) {
    const reason = `Refusing to run tests against "${database}": its name must end in _test`;
    console.error(reason);
    throw new Error(reason);
  }

  const admin = new Client({ connectionString: new URL("/postgres", url).toString() });
  await admin.connect();
  try {
    const exists = await admin.query("select 1 from pg_database where datname = $1", [database]);
    if (exists.rowCount === 0) await admin.query(`create database "${database}"`);
    await admin.query(`alter database "${database}" set timezone to 'America/New_York'`);
  } finally {
    await admin.end();
  }

  const pool = new Pool({ connectionString: url.toString() });
  try {
    await migrate(drizzle({ client: pool }), {
      migrationsFolder: new URL("../drizzle", import.meta.url).pathname,
    });
    const { rows } = await pool.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public'",
    );
    const tables = rows.map(({ tablename }) => `"${tablename}"`).join(", ");
    if (tables) await pool.query(`truncate ${tables} cascade`);
  } finally {
    await pool.end();
  }
}
