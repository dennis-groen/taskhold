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
    // The aisles in the order this shop has them (shopping-aisles.ts), set by the household. Null
    // keeps the usual order; aisles missing from it, or added since, go where the usual order has them.
    aisleOrder: text("aisle_order").array(),
    // Whether the list sorts its items into aisles, set by the household when the app's guess from
    // its items is wrong. Null leaves it to the items (plain-lists.ts in the web app).
    sortByAisle: boolean("sort_by_aisle"),
    createdAt: instant("created_at").default(now).notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [index("shopping_list_householdId_idx").on(table.householdId)],
);

/**
 * A photo on a shopping item: the right outlet cover, the shampoo with the green cap. Kept in
 * Postgres for now (docs/adr/0008); only shopping-photos.repo.ts reads or writes `sealed`. The item
 * points at the photo (shopping_item.photo_id). Removing it, replacing it, or deleting its item
 * only unlinks it, so Undo can link it again; the sweep deletes it a while later.
 */
export const shoppingPhoto = pgTable(
  "shopping_photo",
  {
    // Chosen by the app, so an upload that waited offline, or was sent twice, stores one photo
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    addedById: text("added_by_id").references(() => user.id, { onDelete: "set null" }),
    // image/jpeg or image/webp, as its first bytes say (photo-bytes.ts)
    contentType: text("content_type").notNull(),
    // The photo's size before sealing, for the household's cap
    size: integer("size").notNull(),
    // The image, sealed under DATA_ENCRYPTION_KEY and bound to the household and photo id
    sealed: bytea("sealed").notNull(),
    createdAt: instant("created_at").default(now).notNull(),
    // When an item last stopped pointing at it; null while one does. Swept a while after.
    unlinkedAt: instant("unlinked_at"),
  },
  (table) => [index("shopping_photo_householdId_idx").on(table.householdId)],
);

export const shoppingItem = pgTable(
  "shopping_item",
  {
    // Clients may pick the id, so an item added optimistically keeps it once saved
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    listId: text("list_id")
      .notNull()
      .references(() => shoppingList.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    quantity: text("quantity"),
    // People can leave or delete their account; their items stay on the list
    addedById: text("added_by_id").references(() => user.id, { onDelete: "set null" }),
    checkedById: text("checked_by_id").references(() => user.id, { onDelete: "set null" }),
    // Null while the item still needs buying
    checkedAt: instant("checked_at"),
    createdAt: instant("created_at").default(now).notNull(),
    // Its photo, if it has one. One item per photo; the sweep only deletes photos nothing points at.
    photoId: text("photo_id").references(() => shoppingPhoto.id, { onDelete: "set null" }),
  },
  (table) => [
    index("shopping_item_listId_idx").on(table.listId),
    uniqueIndex("shopping_item_photoId_idx").on(table.photoId),
  ],
);

/**
 * What the household has bought, for "buy again" suggestions. A row is written when an item is
 * ticked off and removed when it's unticked, and it outlives the item: "Done shopping" deletes
 * the items, not their history. No link to the person who bought it; only the household's names.
 */
export const shoppingPurchase = pgTable(
  "shopping_purchase",
  {
    // The ticked item's id, so ticking twice, or putting a cleared item back, records it once
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    // Which list it was bought from, so suggestions follow the list. Nullable so deleting a list
    // keeps its purchase history and older rows stay valid.
    listId: text("list_id").references(() => shoppingList.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    // The amount bought, so "buy again" can pre-fill the usual quantity
    quantity: text("quantity"),
    boughtAt: instant("bought_at").default(now).notNull(),
  },
  (table) => [
    index("shopping_purchase_household_bought_idx").on(table.householdId, table.boughtAt),
  ],
);

/**
 * A trip to the shop for a list, by one or more members (shoppingTripStay). Starting one tells the
 * household; it ends with "Done shopping", when the last of them leaves, or by itself TRIP_LASTS
 * after it started (shopping-trips.ts). One running per list.
 */
export const shoppingTrip = pgTable(
  "shopping_trip",
  {
    // The id of the stay that started it, chosen by the app
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    listId: text("list_id")
      .notNull()
      .references(() => shoppingList.id, { onDelete: "cascade" }),
    // Who started it. Who's out now is in shoppingTripStay. Null once they've deleted their account,
    // which leaves the others on the trip.
    shopperId: text("shopper_id").references(() => user.id, { onDelete: "set null" }),
    startedAt: instant("started_at").default(now).notNull(),
    endedAt: instant("ended_at"),
    // Whether starting it sent notifications, so a restart soon after doesn't send them again
    notified: boolean("notified").default(false).notNull(),
    // Ticked by someone on the trip and cleared from the list before it ended, so "Got" still counts
    // them. Ids, so an item Undo puts back isn't counted twice.
    clearedItemIds: text("cleared_item_ids")
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    // No longer read: it's kept per person now (shoppingTripStay.toldUntil). Still here for the
    // API version running while this one is deployed; a later migration can drop it.
    toldShopperUntil: instant("told_shopper_until"),
  },
  (table) => [
    index("shopping_trip_listId_startedAt_idx").on(table.listId, table.startedAt),
    uniqueIndex("shopping_trip_one_running_per_list")
      .on(table.listId)
      .where(sql`${table.endedAt} is null`),
  ],
);

/** Someone's time on a trip, from starting or joining it until they leave. Joining again is a new one. */
export const shoppingTripStay = pgTable(
  "shopping_trip_stay",
  {
    // Chosen by the app, so a start or join sent twice counts once
    id: text("id").primaryKey(),
    tripId: text("trip_id")
      .notNull()
      .references(() => shoppingTrip.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    joinedAt: instant("joined_at").default(now).notNull(),
    // Null while they're out
    leftAt: instant("left_at"),
    // The newest add by someone else that they've been told about while out (shopping.scheduler.ts);
    // null until the first. Moving it forward claims the telling.
    toldUntil: instant("told_until"),
  },
  (table) => [
    index("shopping_trip_stay_tripId_idx").on(table.tripId),
    uniqueIndex("shopping_trip_stay_one_per_person")
      .on(table.tripId, table.userId)
      .where(sql`${table.leftAt} is null`),
  ],
);

/**
 * Where the household keeps an item it has moved to another aisle: "Oat milk" in Dairy & Eggs, say.
 * The app works out an item's aisle from its name, and a row here wins over that on every list.
 */
export const shoppingAisleChoice = pgTable(
  "shopping_aisle_choice",
  {
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    // The item's name as the app matches it (lowercase, singular), so "Oat milks" follows "oat milk"
    name: text("name").notNull(),
    // One of AISLES (shopping-aisles.ts). Text, so a renamed aisle leaves old rows readable.
    aisle: text("aisle").notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.householdId, table.name] })],
);
