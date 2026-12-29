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

// Every request body the API accepts is a few hundred bytes of JSON; refuse anything that
// would make the process buffer megabytes before a handler sees it. The one exception, a photo on
// a shopping item, has a limit of its own on its route.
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

// Each feature owns a path prefix and decides its own auth (see protectedRouter)
export const app = new Hono()
  .basePath("/api")
  .onError(errorHandler)
  .use(requestId())
  .use(requestLogger())
  // What the API answers is one person's or one household's: no browser, proxy or CDN may keep
  // it. A response that already says how to cache itself (the live stream) keeps its own header.
  .use(async (c, next) => {
    await next();
    if (!c.res.headers.has("Cache-Control")) c.res.headers.set("Cache-Control", "no-store");
  })
  // API responses are JSON or redirects, never pages: nothing in them may load or run anything,
  // and they may not be framed. The web app's own policy is in apps/web/content-security-policy.ts.
  .use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      xFrameOptions: "DENY",
      // HTTPS only, for this host. Hono's default adds includeSubDomains, which would also force
      // HTTPS on every other subdomain of the production domain.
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
