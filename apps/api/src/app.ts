import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";

import { env } from "./env.ts";
import { authRoutes } from "./features/auth/auth.routes.ts";
import { awayRoutes } from "./features/away/away.routes.ts";
import { demoRoutes } from "./features/demo/demo.routes.ts";
import { choreRoutes } from "./features/chores/chores.routes.ts";
import { houseInfoRoutes } from "./features/house-info/house-info.routes.ts";
import { householdRoutes } from "./features/households/households.routes.ts";
import { liveRoutes } from "./features/live/live.routes.ts";
import { reminderRoutes } from "./features/reminders/reminders.routes.ts";
import { sendsPhoto, shoppingRoutes } from "./features/shopping/shopping.routes.ts";
import { mealRoutes } from "./features/meals/meals.routes.ts";
import { todoRoutes } from "./features/todos/todos.routes.ts";
import { viewerRoutes } from "./features/viewer/viewer.routes.ts";
import { errorHandler } from "./lib/error-handler.ts";
import type { ApiErrorBody } from "./lib/errors.ts";
import { requestLogger } from "./lib/request-logger.ts";

const MAX_BODY_BYTES = 64 * 1024;

const limitBodies = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: (c) =>
    c.json(
      {
        error: { code: "PAYLOAD_TOO_LARGE", message: "The request is too large." },
      } satisfies ApiErrorBody,
      413,
    ),
});

export const app = new Hono()
  .basePath("/api")
  .onError(errorHandler)
  .use(requestId())
  .use(requestLogger())
  .use(async (c, next) => {
    await next();
    if (!c.res.headers.has("Cache-Control")) c.res.headers.set("Cache-Control", "no-store");
  })
  .use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      xFrameOptions: "DENY",
      strictTransportSecurity: "max-age=15552000",
    }),
  )
  .use((c, next) => (sendsPhoto(c.req) ? next() : limitBodies(c, next)))
  .get("/health", (c) => c.json({ status: "ok", commit: env.APP_COMMIT ?? null }, 200))
  .route("/auth", authRoutes)
  .route("/viewer", viewerRoutes)
  .route("/households", householdRoutes)
  .route("/shopping", shoppingRoutes)
  .route("/chores", choreRoutes)
  .route("/away", awayRoutes)
  .route("/todos", todoRoutes)
  .route("/house-info", houseInfoRoutes)
  .route("/meals", mealRoutes)
  .route("/live", liveRoutes)
  .route("/reminders", reminderRoutes)
  .route("/demo", demoRoutes);
