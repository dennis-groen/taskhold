// HTTP layer for time away: validates input, calls the service, picks status codes.
import { validate } from "../../lib/validation.ts";
import { protectedRouter } from "../auth/auth.middleware.ts";
import * as awayService from "./away.service.ts";
import { createTripBody, endTripBody, tripParam, updateTripBody } from "./away.schema.ts";

export const awayRoutes = protectedRouter()
  .get("/", async (c) => {
    const trips = await awayService.getTrips(c.get("user").id);
    return c.json({ trips }, 200);
  })
  .post("/", validate("json", createTripBody), async (c) => {
    const trip = await awayService.createTrip(c.get("user").id, c.req.valid("json"));
    return c.json({ trip }, 201);
  })
  .patch("/:tripId", validate("param", tripParam), validate("json", updateTripBody), async (c) => {
    const { tripId } = c.req.valid("param");
    const trip = await awayService.updateTrip(c.get("user").id, tripId, c.req.valid("json"));
    return c.json({ trip }, 200);
  })
  .delete("/:tripId", validate("param", tripParam), async (c) => {
    const { tripId } = c.req.valid("param");
    await awayService.deleteTrip(c.get("user").id, tripId);
    return c.body(null, 204);
  })
  .post("/:tripId/end", validate("param", tripParam), validate("json", endTripBody), async (c) => {
    const { tripId } = c.req.valid("param");
    const trip = await awayService.endTrip(c.get("user").id, tripId, c.req.valid("json").today);
    return c.json({ trip }, 200);
  });
