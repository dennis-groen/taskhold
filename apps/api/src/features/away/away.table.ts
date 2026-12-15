import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

import { instant, now, plainDate } from "../../db/columns.ts";
import { household, householdMember } from "../households/households.table.ts";

// A trip: days when some of a household's members are away (GLOSSARY.md: Away). While it lasts,
// the chores that wait for them are held (chore-schedule.ts, docs/adr/0007).
export const awayTrip = pgTable(
  "away_trip",
  {
    // The app may pick the id, so a trip set offline is made once
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    // Plain dates like due dates: the first and last day away, both included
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

// Who's on a trip. Tied to the membership, not the person, so leaving the household takes them
// off its trips, and joining again later doesn't put them back.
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
