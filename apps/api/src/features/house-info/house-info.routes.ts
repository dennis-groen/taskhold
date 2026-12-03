// HTTP layer for House info: validates input, calls the service, picks status codes.
import { validate } from "../../lib/validation.ts";
import { protectedRouter } from "../auth/auth.middleware.ts";
import * as houseInfoService from "./house-info.service.ts";
import {
  acknowledgeDepartureBody,
  createEntryBody,
  entryParam,
  updateEntryBody,
} from "./house-info.schema.ts";

export const houseInfoRoutes = protectedRouter()
  .get("/", async (c) => {
    const houseInfo = await houseInfoService.getHouseInfo(c.get("user").id);
    return c.json(houseInfo, 200);
  })
  .post("/", validate("json", createEntryBody), async (c) => {
    const entry = await houseInfoService.createEntry(c.get("user").id, c.req.valid("json"));
    return c.json({ entry }, 201);
  })
  // Registered before /:entryId so "departure" isn't read as an entry id
  .post("/departure/acknowledge", validate("json", acknowledgeDepartureBody), async (c) => {
    await houseInfoService.acknowledgeDeparture(c.get("user").id, c.req.valid("json").leftAt);
    return c.body(null, 204);
  })
  .put("/:entryId", validate("param", entryParam), validate("json", updateEntryBody), async (c) => {
    const { entryId } = c.req.valid("param");
    const entry = await houseInfoService.updateEntry(
      c.get("user").id,
      entryId,
      c.req.valid("json"),
    );
    return c.json({ entry }, 200);
  })
  .delete("/:entryId", validate("param", entryParam), async (c) => {
    const { entryId } = c.req.valid("param");
    await houseInfoService.deleteEntry(c.get("user").id, entryId);
    return c.body(null, 204);
  });
