// The feature's contract: request input and the shapes returned to clients, as zod schemas
// and their inferred types. Response shapes are inferred from the Drizzle table columns.
import { createInsertSchema, createSelectSchema, createUpdateSchema } from "drizzle-orm/zod";
import { z } from "zod";

import { instantSchema } from "../../db/zod.ts";
import { user } from "../auth/auth.table.ts";
import { AISLES } from "./shopping-aisles.ts";
import { shoppingItem, shoppingList, shoppingPurchase } from "./shopping.table.ts";

// Far above what a household uses; it keeps one account from filling the shared database
export const MAX_LISTS = 50;

const listName = (schema: z.ZodString) =>
  schema.trim().min(1, "Give the list a name.").max(60, "Keep the name under 60 characters.");

const itemName = (schema: z.ZodString) =>
  schema.trim().min(1, "Type what you need.").max(100, "Keep items under 100 characters.");

// Free text, so "2", "500 g" and "a few" all work. Blank means no quantity.
const quantity = (schema: z.ZodString) =>
  schema
    .trim()
    .max(20, "Keep the quantity under 20 characters.")
    .transform((value) => value || null);

const listFields = { id: (schema: z.ZodString) => schema.pipe(z.uuid()), name: listName };
const itemFields = {
  id: (schema: z.ZodString) => schema.pipe(z.uuid()),
  name: itemName,
  quantity,
  photoId: (schema: z.ZodString) => schema.pipe(z.uuid()),
};

export const listParam = z.object({
  listId: z.string().min(1).max(64),
});

/** Lists asked for together, their ids in one comma-separated value: no more than a household has */
export const listsWithItemsQuery = z.object({
  ids: z
    .string()
    .transform((ids) => ids.split(","))
    .pipe(z.array(z.uuid()).max(MAX_LISTS)),
});

export const itemParam = listParam.extend({
  itemId: z.string().min(1).max(64),
});

/** A photo's id is the app's own, chosen as it's taken */
export const photoParam = z.object({ photoId: z.uuid() });

export const itemPhotoParam = itemParam.extend(photoParam.shape);

export const listBody = createInsertSchema(shoppingList, listFields).pick({ name: true });

// The id is optional: the app may choose it, so a list it makes keeps its identity
export const createListBody = createInsertSchema(shoppingList, listFields)
  .pick({ id: true, name: true })
  .partial({ id: true });

export const addItemBody = createInsertSchema(shoppingItem, itemFields)
  .pick({
    // Optional client-chosen id, so an optimistically added item keeps its identity
    id: true,
    name: true,
    quantity: true,
    // A photo the household still keeps, for Undo of a removed item; older apps leave it out
    photoId: true,
  })
  // Keep nullable/defaulted insert fields optional in the inferred request type.
  .partial({ id: true, quantity: true, photoId: true });

export const updateItemBody = z
  .object(
    createUpdateSchema(shoppingItem, itemFields).pick({ name: true, quantity: true, photoId: true })
      .shape,
  )
  .extend({ checked: z.boolean().optional() })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Nothing to change.",
  });

export const forgetHistoryBody = z.object({
  names: z.array(itemName(z.string())).min(1).max(20),
});

/** Starts a trip or joins the one running; the id is the person's stay on it (shopping-trips.ts) */
export const startTripBody = z.object({ id: z.uuid() });

/**
 * Clears the ticked items. `joinedAt` is the caller's place on the trip when they tapped it, as the
 * list gave it. Apps from before shopping together send no body.
 */
export const clearCheckedBody = z.object({ joinedAt: z.iso.datetime().optional() });

const aisleSchema = z.enum(AISLES);

/** Moves an item, by name, to another aisle on all the household's lists; null puts it back */
export const setAisleBody = z.object({
  // The name as the app matches it: lowercase and trimmed
  name: itemName(z.string()).transform((name) => name.toLowerCase()),
  aisle: aisleSchema.nullable(),
});

/** The list's aisles in the order the shop has them; null goes back to the usual order */
export const aisleOrderBody = z.object({
  order: z
    .array(aisleSchema)
    .max(AISLES.length)
    .refine((order) => new Set(order).size === order.length, {
      message: "Each aisle goes in once.",
    })
    .nullable(),
});

/** Whether the list sorts into aisles; null leaves it to its items */
export const sortByAisleBody = z.object({ sortByAisle: z.boolean().nullable() });

export type CreateListInput = z.output<typeof createListBody>;
export type AddItemInput = z.output<typeof addItemBody>;
export type UpdateItemInput = z.output<typeof updateItemBody>;

const listColumns = createSelectSchema(shoppingList, {
  createdAt: (schema) => schema.pipe(instantSchema),
});
const itemColumns = createSelectSchema(shoppingItem, {
  checkedAt: (schema) => schema.pipe(instantSchema),
  createdAt: (schema) => schema.pipe(instantSchema),
});
const userColumns = createSelectSchema(user).pick({ id: true, name: true });

export const shoppingListSummarySchema = listColumns
  .pick({ id: true, name: true })
  .extend({ itemCount: z.number(), openCount: z.number() });

export const shoppingItemRecordSchema = itemColumns
  .pick({ id: true, name: true, quantity: true, checkedAt: true, createdAt: true, photoId: true })
  .extend({ addedBy: userColumns.nullable(), checkedBy: userColumns.nullable() });

export const shoppingItemSchema = shoppingItemRecordSchema.extend({ checked: z.boolean() });

export const shoppingTripSchema = z.object({
  id: z.string(),
  /**
   * For apps from before a trip could have several people, which take a trip as their own when this
   * is them: whoever asks if they're on it, else the first still out. Newer apps read `shoppers`.
   */
  shopper: userColumns.nullable(),
  startedAt: instantSchema,
  /** Who's out now, first to join first */
  shoppers: z.array(userColumns.extend({ joinedAt: instantSchema })),
});

export const shoppingListSchema = listColumns.pick({ id: true, name: true }).extend({
  items: z.array(shoppingItemSchema),
  trip: shoppingTripSchema.nullable(),
  /** The aisles in this shop's order; null for the usual order. Older apps ignore it. */
  aisleOrder: z.array(aisleSchema).nullable(),
  /**
   * True or false when the household chose whether the list sorts into aisles; null to decide by
   * its items. Older apps ignore it and sort by the items' names, as before.
   */
  sortByAisle: z.boolean().nullable(),
});

/** Several lists, each as GET /lists/:listId sends it */
export const listsWithItemsSchema = z.object({ lists: z.array(shoppingListSchema) });

/** An item the household keeps in another aisle than its name suggests */
export const aisleChoiceSchema = z.object({ name: z.string(), aisle: aisleSchema });

const purchaseColumns = createSelectSchema(shoppingPurchase);

/**
 * One name the household has bought, for "buy again": how often, when first and last, its usual
 * quantity, which lists it's been bought on, and names often bought on the same trip.
 */
export const boughtItemSchema = purchaseColumns.pick({ name: true, quantity: true }).extend({
  /** Days it was bought on; two on one day count once */
  trips: z.number(),
  firstBoughtAt: instantSchema,
  lastBoughtAt: instantSchema,
  /** Lists this item has been bought on; empty for older rows or deleted lists */
  listIds: z.array(z.string()),
  /** Other item names frequently bought on the same trip, strongest pairs first */
  pairedWith: z.array(z.string()),
});

export type ShoppingListSummary = z.infer<typeof shoppingListSummarySchema>;
export type ShoppingItemRecord = z.infer<typeof shoppingItemRecordSchema>;
export type ShoppingItem = z.infer<typeof shoppingItemSchema>;
export type ShoppingTrip = z.infer<typeof shoppingTripSchema>;
export type ShoppingList = z.infer<typeof shoppingListSchema>;
export type ListsWithItems = z.infer<typeof listsWithItemsSchema>;
export type BoughtItem = z.infer<typeof boughtItemSchema>;
export type AisleChoice = z.infer<typeof aisleChoiceSchema>;
