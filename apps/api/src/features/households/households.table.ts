import { boolean, index, integer, pgEnum, pgTable, text } from "drizzle-orm/pg-core";

import { instant, now } from "../../db/columns.ts";

import { user } from "../auth/auth.table.ts";

export const householdRole = pgEnum("household_role", ["owner", "member"]);
export type HouseholdRole = (typeof householdRole.enumValues)[number];

export const household = pgTable("household", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  inviteCode: text("invite_code").notNull().unique(),
  demo: boolean("demo").default(false).notNull(),
  demoWrites: integer("demo_writes").default(0).notNull(),
  demoIp: text("demo_ip"),
  createdAt: instant("created_at").default(now).notNull(),
  updatedAt: instant("updated_at")
    .default(now)
    .$onUpdate(() => Temporal.Now.instant())
    .notNull(),
});

export const householdMember = pgTable(
  "household_member",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    role: householdRole("role").notNull(),
    joinedAt: instant("joined_at").default(now).notNull(),
  },
  (table) => [index("household_member_householdId_idx").on(table.householdId)],
);

export const inviteCodeAttempt = pgTable(
  "invite_code_attempt",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    identity: text("identity"),
    attemptedAt: instant("attempted_at").default(now).notNull(),
  },
  (table) => [
    index("invite_code_attempt_identity_attemptedAt_idx").on(table.identity, table.attemptedAt),
  ],
);

export const householdDeparture = pgTable(
  "household_departure",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    leftAt: instant("left_at").default(now).notNull(),
  },
  (table) => [index("household_departure_householdId_idx").on(table.householdId)],
);
