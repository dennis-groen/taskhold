import { sql, type SQLWrapper } from "drizzle-orm";
import { boolean, check, index, integer, pgEnum, pgTable, text } from "drizzle-orm/pg-core";

import { instant, now, plainDate } from "../../db/columns.ts";

import { user } from "../auth/auth.table.ts";
import { household } from "../households/households.table.ts";

export const repeatUnit = pgEnum("chore_repeat_unit", ["day", "week", "month"]);
export type RepeatUnit = (typeof repeatUnit.enumValues)[number];

export const repeatKind = pgEnum("chore_repeat_kind", ["rolling", "fixed"]);
export type RepeatKind = (typeof repeatKind.enumValues)[number];

export const repeatColumns = {
  repeatEvery: integer("repeat_every"),
  repeatUnit: repeatUnit("repeat_unit"),
  repeatKind: repeatKind("repeat_kind").default("rolling").notNull(),
  repeatDays: integer("repeat_days").array(),
  repeatWeek: integer("repeat_week"),
  repeatAnchor: plainDate("repeat_anchor"),
};

export const repeatChecks = (
  name: string,
  table: Record<keyof typeof repeatColumns | "dueOn", SQLWrapper>,
) => [
  check(
    `${name}_repeat_check`,
    sql`(${table.repeatEvery} is null and ${table.repeatUnit} is null) or (${table.repeatEvery} > 0 and ${table.repeatUnit} is not null and ${table.dueOn} is not null)`,
  ),
  check(
    `${name}_repeat_kind_check`,
    sql`case when ${table.repeatKind} = 'fixed' then ${table.repeatEvery} is not null and ${table.repeatAnchor} is not null and cardinality(${table.repeatDays}) between 1 and 7 and (${table.repeatUnit}::text = 'week' or (${table.repeatUnit}::text = 'month' and cardinality(${table.repeatDays}) = 1)) else ${table.repeatDays} is null and ${table.repeatAnchor} is null and ${table.repeatUnit}::text is distinct from 'month' end`,
  ),
  check(
    `${name}_repeat_week_check`,
    sql`${table.repeatWeek} is null or (${table.repeatWeek} in (1, 2, 3, 4, -1) and ${table.repeatUnit}::text is not distinct from 'month' and ${table.repeatDays}[1] between 1 and 7)`,
  ),
];

export const chore = pgTable(
  "chore",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    notes: text("notes"),
    ...repeatColumns,
    dueOn: plainDate("due_on"),
    assigneeId: text("assignee_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: instant("created_at").default(now).notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [
    index("chore_householdId_idx").on(table.householdId),
    index("chore_assigneeId_idx").on(table.assigneeId),
    ...repeatChecks("chore", table),
  ],
);

export const choreCompletion = pgTable(
  "chore_completion",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    choreId: text("chore_id")
      .notNull()
      .references(() => chore.id, { onDelete: "cascade" }),
    completedById: text("completed_by_id").references(() => user.id, { onDelete: "set null" }),
    completedOn: plainDate("completed_on").notNull(),
    skipped: boolean("skipped").default(false).notNull(),
    previousDueOn: plainDate("previous_due_on"),
    nextDueOn: plainDate("next_due_on"),
    createdAt: instant("created_at").default(now).notNull(),
  },
  (table) => [
    index("chore_completion_choreId_createdAt_idx").on(table.choreId, table.createdAt),
    index("chore_completion_completedById_idx").on(table.completedById),
  ],
);
