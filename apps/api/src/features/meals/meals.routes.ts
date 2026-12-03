// HTTP layer for meals: validates input, calls the service, picks status codes.
import { validate } from "../../lib/validation.ts";
import { protectedRouter } from "../auth/auth.middleware.ts";
import * as mealsService from "./meals.service.ts";
import {
  mealParam,
  planMealBody,
  plannedMealParam,
  updateMealBody,
  updatePlannedMealBody,
} from "./meals.schema.ts";

export const mealRoutes = protectedRouter()
  .get("/", async (c) => {
    const meals = await mealsService.getMeals(c.get("user").id);
    return c.json(meals, 200);
  })
  .post("/planned", validate("json", planMealBody), async (c) => {
    const planned = await mealsService.planMeal(c.get("user").id, c.req.valid("json"));
    return c.json(planned, 201);
  })
  .patch(
    "/planned/:plannedMealId",
    validate("param", plannedMealParam),
    validate("json", updatePlannedMealBody),
    async (c) => {
      const { plannedMealId } = c.req.valid("param");
      const plannedMeal = await mealsService.updatePlannedMeal(
        c.get("user").id,
        plannedMealId,
        c.req.valid("json"),
      );
      return c.json({ plannedMeal }, 200);
    },
  )
  .delete("/planned/:plannedMealId", validate("param", plannedMealParam), async (c) => {
    const { plannedMealId } = c.req.valid("param");
    await mealsService.deletePlannedMeal(c.get("user").id, plannedMealId);
    return c.body(null, 204);
  })
  .patch("/:mealId", validate("param", mealParam), validate("json", updateMealBody), async (c) => {
    const { mealId } = c.req.valid("param");
    const meal = await mealsService.updateMeal(c.get("user").id, mealId, c.req.valid("json"));
    return c.json({ meal }, 200);
  });
