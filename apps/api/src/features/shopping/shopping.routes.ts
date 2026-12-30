import { bodyLimit } from "hono/body-limit";

import type { ApiErrorBody } from "../../lib/errors.ts";
import { validate } from "../../lib/validation.ts";
import { protectedRouter } from "../auth/auth.middleware.ts";
import { MAX_PHOTO_BYTES } from "./photo-limits.ts";
import { photoTooLarge } from "./shopping.errors.ts";
import * as shoppingService from "./shopping.service.ts";
import {
  addItemBody,
  aisleOrderBody,
  createListBody,
  forgetHistoryBody,
  itemParam,
  itemPhotoParam,
  listBody,
  listParam,
  listsWithItemsQuery,
  photoParam,
  setAisleBody,
  sortByAisleBody,
  clearCheckedBody,
  startTripBody,
  updateItemBody,
  type ListsWithItems,
} from "./shopping.schema.ts";

const PHOTO_UPLOAD = /^\/api\/shopping\/lists\/[^/]+\/items\/[^/]+\/photo\/[^/]+$/;

export function sendsPhoto(request: { method: string; path: string }): boolean {
  return request.method === "PUT" && PHOTO_UPLOAD.test(request.path);
}

export const shoppingRoutes = protectedRouter()
  .get("/photos/:photoId", validate("param", photoParam), async (c) => {
    const photo = await shoppingService.getPhoto(c.get("user").id, c.req.valid("param").photoId);
    return c.body(photo.bytes, 200, { "Content-Type": photo.type });
  })
  .get("/history", async (c) => {
    const items = await shoppingService.getPurchaseHistory(c.get("user").id);
    return c.json({ items }, 200);
  })
  .post("/history/forget", validate("json", forgetHistoryBody), async (c) => {
    const removed = await shoppingService.forgetPurchaseHistory(
      c.get("user").id,
      c.req.valid("json").names,
    );
    return c.json({ removed }, 200);
  })
  .get("/aisles", async (c) => {
    const choices = await shoppingService.getAisleChoices(c.get("user").id);
    return c.json({ choices }, 200);
  })
  .put("/aisles", validate("json", setAisleBody), async (c) => {
    await shoppingService.setAisleChoice(c.get("user").id, c.req.valid("json"));
    return c.body(null, 204);
  })
  .get("/lists", async (c) => {
    const lists = await shoppingService.getLists(c.get("user").id);
    return c.json({ lists }, 200);
  })
  .post("/lists", validate("json", createListBody), async (c) => {
    const list = await shoppingService.createList(c.get("user").id, c.req.valid("json"));
    return c.json({ list }, 201);
  })
  .get("/lists-with-items", validate("query", listsWithItemsQuery), async (c) => {
    const lists = await shoppingService.getListsWithItems(
      c.get("user").id,
      c.req.valid("query").ids,
    );
    return c.json({ lists } satisfies ListsWithItems, 200);
  })
  .get("/lists/:listId", validate("param", listParam), async (c) => {
    const { listId } = c.req.valid("param");
    const list = await shoppingService.getList(c.get("user").id, listId);
    return c.json({ list }, 200);
  })
  .patch("/lists/:listId", validate("param", listParam), validate("json", listBody), async (c) => {
    const { listId } = c.req.valid("param");
    await shoppingService.renameList(c.get("user").id, listId, c.req.valid("json").name);
    return c.body(null, 204);
  })
  .put(
    "/lists/:listId/aisle-order",
    validate("param", listParam),
    validate("json", aisleOrderBody),
    async (c) => {
      const { listId } = c.req.valid("param");
      const aisleOrder = c.req.valid("json").order;
      await shoppingService.setListAisles(c.get("user").id, listId, { aisleOrder });
      return c.body(null, 204);
    },
  )
  .put(
    "/lists/:listId/sort-by-aisle",
    validate("param", listParam),
    validate("json", sortByAisleBody),
    async (c) => {
      const { listId } = c.req.valid("param");
      await shoppingService.setListAisles(c.get("user").id, listId, c.req.valid("json"));
      return c.body(null, 204);
    },
  )
  .delete("/lists/:listId", validate("param", listParam), async (c) => {
    const { listId } = c.req.valid("param");
    await shoppingService.deleteList(c.get("user").id, listId);
    return c.body(null, 204);
  })
  .post(
    "/lists/:listId/items",
    validate("param", listParam),
    validate("json", addItemBody),
    async (c) => {
      const { listId } = c.req.valid("param");
      const item = await shoppingService.addItem(c.get("user").id, listId, c.req.valid("json"));
      return c.json({ item }, 201);
    },
  )
  .patch(
    "/lists/:listId/items/:itemId",
    validate("param", itemParam),
    validate("json", updateItemBody),
    async (c) => {
      const item = await shoppingService.updateItem(
        c.get("user").id,
        c.req.valid("param"),
        c.req.valid("json"),
      );
      return c.json({ item }, 200);
    },
  )
  .put(
    "/lists/:listId/items/:itemId/photo/:photoId",
    bodyLimit({
      maxSize: MAX_PHOTO_BYTES,
      onError: (c) => {
        const { code, message } = photoTooLarge();
        return c.json({ error: { code, message } } satisfies ApiErrorBody, 413);
      },
    }),
    validate("param", itemPhotoParam),
    async (c) => {
      const user = c.get("user");
      const bytes = new Uint8Array(await c.req.arrayBuffer());
      const item = await shoppingService.addItemPhoto(user.id, c.req.valid("param"), {
        bytes,
        demo: user.isAnonymous === true,
      });
      return c.json({ item }, 200);
    },
  )
  .delete("/lists/:listId/items/:itemId", validate("param", itemParam), async (c) => {
    await shoppingService.deleteItem(c.get("user").id, c.req.valid("param"));
    return c.body(null, 204);
  })
  .post(
    "/lists/:listId/clear-checked",
    validate("param", listParam),
    validate("json", clearCheckedBody),
    async (c) => {
      const removed = await shoppingService.clearCheckedItems(
        c.get("user").id,
        c.req.valid("param").listId,
        c.req.valid("json"),
      );
      return c.json({ removed }, 200);
    },
  )
  .post(
    "/lists/:listId/trip",
    validate("param", listParam),
    validate("json", startTripBody),
    async (c) => {
      const trip = await shoppingService.startTrip(
        c.get("user").id,
        c.req.valid("param").listId,
        c.req.valid("json"),
      );
      return c.json({ trip }, 200);
    },
  )
  .delete("/lists/:listId/trip", validate("param", listParam), async (c) => {
    await shoppingService.endTrip(c.get("user").id, c.req.valid("param").listId);
    return c.body(null, 204);
  });
