import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

import { instant, now, plainDate } from "../../db/columns.ts";
import { household, householdMember } from "../households/households.table.ts";

export const awayTrip = pgTable(
  "away_trip",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    firstDay: plainDate("first_day").notNull(),
    lastDay: plainDate("last_day").notNull(),
    createdAt: instant("created_at").default(now).notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [
    index("away_trip_householdId_idx").on(table.householdId),
    check("away_trip_days_check", sql`${table.firstDay} <= ${table.lastDay}`),
  ],
);

export const awayMember = pgTable(
  "away_member",
  {
    tripId: text("trip_id")
      .notNull()
      .references(() => awayTrip.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => householdMember.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.tripId, table.memberId] }),
    index("away_member_memberId_idx").on(table.memberId),
  ],
);
