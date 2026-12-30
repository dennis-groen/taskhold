import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";

import { app } from "./app.ts";
import type { ApiErrorBody } from "./lib/errors.ts";

export function createServer(webRoot: string | undefined) {
  const server = new Hono().route("/", app);
  if (!webRoot) return server;

  return server
    .all("/api/*", (c) =>
      c.json(
        { error: { code: "NOT_FOUND", message: "There's nothing here." } } satisfies ApiErrorBody,
        404,
      ),
    )
    .use(
      "*",
      secureHeaders({
        contentSecurityPolicy: { frameAncestors: ["'none'"] },
        xFrameOptions: "DENY",
        referrerPolicy: "strict-origin-when-cross-origin",
        strictTransportSecurity: "max-age=15552000",
      }),
    )
    .use("*", async (c, next) => {
      await next();
      c.res.headers.set("Cache-Control", cacheControl(c.req.path, c.res.status));
    })
    .get("*", serveStatic({ root: webRoot, precompressed: true }))
    .get("/assets/*", (c) => c.text("Not found", 404))
    .get("*", serveStatic({ root: webRoot, path: "index.html" }));
}

function cacheControl(path: string, status: number): string {
  if (status >= 400) return "no-store";
  return path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
}
