import { createInsertSchema, createSelectSchema, createUpdateSchema } from "drizzle-orm/zod";
import { z } from "zod";

import { instantSchema } from "../../db/zod.ts";
import { user } from "../auth/auth.table.ts";
import { AISLES } from "./shopping-aisles.ts";
import { shoppingItem, shoppingList, shoppingPurchase } from "./shopping.table.ts";

export const MAX_LISTS = 50;

const listName = (schema: z.ZodString) =>
  schema.trim().min(1, "Give the list a name.").max(60, "Keep the name under 60 characters.");

const itemName = (schema: z.ZodString) =>
  schema.trim().min(1, "Type what you need.").max(100, "Keep items under 100 characters.");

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

export const listsWithItemsQuery = z.object({
  ids: z
    .string()
    .transform((ids) => ids.split(","))
    .pipe(z.array(z.uuid()).max(MAX_LISTS)),
});

export const itemParam = listParam.extend({
  itemId: z.string().min(1).max(64),
});

export const photoParam = z.object({ photoId: z.uuid() });

export const itemPhotoParam = itemParam.extend(photoParam.shape);

export const listBody = createInsertSchema(shoppingList, listFields).pick({ name: true });

export const createListBody = createInsertSchema(shoppingList, listFields)
  .pick({ id: true, name: true })
  .partial({ id: true });

export const addItemBody = createInsertSchema(shoppingItem, itemFields)
  .pick({
    id: true,
    name: true,
    quantity: true,
    photoId: true,
  })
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

export const startTripBody = z.object({ id: z.uuid() });

export const clearCheckedBody = z.object({ joinedAt: z.iso.datetime().optional() });

const aisleSchema = z.enum(AISLES);

export const setAisleBody = z.object({
  name: itemName(z.string()).transform((name) => name.toLowerCase()),
  aisle: aisleSchema.nullable(),
});

export const aisleOrderBody = z.object({
  order: z
    .array(aisleSchema)
    .max(AISLES.length)
    .refine((order) => new Set(order).size === order.length, {
      message: "Each aisle goes in once.",
    })
    .nullable(),
});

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
  shopper: userColumns.nullable(),
  startedAt: instantSchema,
  shoppers: z.array(userColumns.extend({ joinedAt: instantSchema })),
});

export const shoppingListSchema = listColumns.pick({ id: true, name: true }).extend({
  items: z.array(shoppingItemSchema),
  trip: shoppingTripSchema.nullable(),
  aisleOrder: z.array(aisleSchema).nullable(),
  sortByAisle: z.boolean().nullable(),
});

export const listsWithItemsSchema = z.object({ lists: z.array(shoppingListSchema) });

export const aisleChoiceSchema = z.object({ name: z.string(), aisle: aisleSchema });

const purchaseColumns = createSelectSchema(shoppingPurchase);

export const boughtItemSchema = purchaseColumns.pick({ name: true, quantity: true }).extend({
  trips: z.number(),
  firstBoughtAt: instantSchema,
  lastBoughtAt: instantSchema,
  listIds: z.array(z.string()),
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
