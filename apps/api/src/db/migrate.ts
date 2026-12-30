import { migrate } from "drizzle-orm/node-postgres/migrator";

import { logger } from "../lib/logger.ts";
import { db, pool } from "./db.ts";

const migrationsFolder = new URL("../../drizzle", import.meta.url).pathname;

try {
  await migrate(db, { migrationsFolder });
  logger.info({ migrationsFolder }, "Database migrations applied");
} finally {
  await pool.end();
}
