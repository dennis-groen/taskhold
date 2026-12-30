import { boolean, index, pgTable, text } from "drizzle-orm/pg-core";

import { instant, now, plainDate, plainTime } from "../../db/columns.ts";

import { user } from "../auth/auth.table.ts";

export const pushSubscription = pgTable(
  "push_subscription",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: instant("created_at").default(now).notNull(),
  },
  (table) => [index("push_subscription_userId_idx").on(table.userId)],
);

export const reminderSetting = pgTable("reminder_setting", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  remindAt: plainTime("remind_at").notNull(),
  timeZone: text("time_zone").notNull(),
  dailySummary: boolean("daily_summary").default(true).notNull(),
  shoppingTrips: boolean("shopping_trips").default(true).notNull(),
  lastSentOn: plainDate("last_sent_on"),
  retryAt: instant("retry_at"),
  lastTestAt: instant("last_test_at"),
  updatedAt: instant("updated_at")
    .default(now)
    .$onUpdate(() => Temporal.Now.instant())
    .notNull(),
});
