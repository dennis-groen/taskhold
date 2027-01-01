import { sql } from "drizzle-orm";
import {
  boolean,
  bytea,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { instant, now } from "../../db/columns.ts";

import { user } from "../auth/auth.table.ts";
import { household } from "../households/households.table.ts";

export const shoppingList = pgTable(
  "shopping_list",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    aisleOrder: text("aisle_order").array(),
    sortByAisle: boolean("sort_by_aisle"),
    createdAt: instant("created_at").default(now).notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [index("shopping_list_householdId_idx").on(table.householdId)],
);

export const shoppingPhoto = pgTable(
  "shopping_photo",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    addedById: text("added_by_id").references(() => user.id, { onDelete: "set null" }),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    sealed: bytea("sealed").notNull(),
    createdAt: instant("created_at").default(now).notNull(),
    unlinkedAt: instant("unlinked_at"),
  },
  (table) => [
    index("shopping_photo_householdId_idx").on(table.householdId),
    index("shopping_photo_addedById_idx").on(table.addedById),
  ],
);

export const shoppingItem = pgTable(
  "shopping_item",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    listId: text("list_id")
      .notNull()
      .references(() => shoppingList.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    quantity: text("quantity"),
    addedById: text("added_by_id").references(() => user.id, { onDelete: "set null" }),
    checkedById: text("checked_by_id").references(() => user.id, { onDelete: "set null" }),
    checkedAt: instant("checked_at"),
    createdAt: instant("created_at").default(now).notNull(),
    photoId: text("photo_id").references(() => shoppingPhoto.id, { onDelete: "set null" }),
  },
  (table) => [
    index("shopping_item_listId_idx").on(table.listId),
    uniqueIndex("shopping_item_photoId_idx").on(table.photoId),
    index("shopping_item_addedById_idx").on(table.addedById),
    index("shopping_item_checkedById_idx").on(table.checkedById),
  ],
);

export const shoppingPurchase = pgTable(
  "shopping_purchase",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    listId: text("list_id").references(() => shoppingList.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    quantity: text("quantity"),
    boughtAt: instant("bought_at").default(now).notNull(),
  },
  (table) => [
    index("shopping_purchase_household_bought_idx").on(table.householdId, table.boughtAt),
    index("shopping_purchase_listId_idx").on(table.listId),
  ],
);

export const shoppingTrip = pgTable(
  "shopping_trip",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    listId: text("list_id")
      .notNull()
      .references(() => shoppingList.id, { onDelete: "cascade" }),
    shopperId: text("shopper_id").references(() => user.id, { onDelete: "set null" }),
    startedAt: instant("started_at").default(now).notNull(),
    endedAt: instant("ended_at"),
    notified: boolean("notified").default(false).notNull(),
    clearedItemIds: text("cleared_item_ids")
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    toldShopperUntil: instant("told_shopper_until"),
  },
  (table) => [
    index("shopping_trip_listId_startedAt_idx").on(table.listId, table.startedAt),
    index("shopping_trip_householdId_idx").on(table.householdId),
    index("shopping_trip_shopperId_idx").on(table.shopperId),
    uniqueIndex("shopping_trip_one_running_per_list")
      .on(table.listId)
      .where(sql`${table.endedAt} is null`),
  ],
);

export const shoppingTripStay = pgTable(
  "shopping_trip_stay",
  {
    id: text("id").primaryKey(),
    tripId: text("trip_id")
      .notNull()
      .references(() => shoppingTrip.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    joinedAt: instant("joined_at").default(now).notNull(),
    leftAt: instant("left_at"),
    toldUntil: instant("told_until"),
  },
  (table) => [
    index("shopping_trip_stay_tripId_idx").on(table.tripId),
    index("shopping_trip_stay_userId_idx").on(table.userId),
    uniqueIndex("shopping_trip_stay_one_per_person")
      .on(table.tripId, table.userId)
      .where(sql`${table.leftAt} is null`),
  ],
);

export const shoppingAisleChoice = pgTable(
  "shopping_aisle_choice",
  {
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    aisle: text("aisle").notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.householdId, table.name] })],
);
