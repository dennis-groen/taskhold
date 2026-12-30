import type { Context, Env, Input } from "hono";
import { createMiddleware } from "hono/factory";
import { matchedRoutes } from "hono/route";

import { env } from "../env.ts";
import { forwardedChain, socketAddress } from "./connection.ts";
import { logger } from "./logger.ts";
import { redactPath } from "./redact-path.ts";
import { recordError, startEvent, type WideEvent } from "./wide-event.ts";

const SLOW_REQUEST_MS = 1000;

export const requestLogger = () =>
  createMiddleware<{ Variables: { requestId: string } }>(async (c, next) => {
    const started = performance.now();

    await startEvent(c.get("requestId"), async (event) => {
      try {
        await next();
        complete(event, c, c.res.status, performance.now() - started);
      } catch (err) {
        recordError(err);
        complete(event, c, 500, performance.now() - started);
        throw err;
      }
    });
  });

function complete(event: WideEvent, c: Context, status: number, durationMs: number) {
  const duration_ms = Math.round(durationMs * 10) / 10;
  const path = redactPath(c.req.path);

  const { request_id, error, db, keep, ...context } = event;
  const line: Record<string, unknown> = {
    request_id,
    outcome: status >= 500 ? "server_error" : status >= 400 ? "client_error" : "success",
    http: {
      method: c.req.method,
      route: handlerRoute(c),
      path,
      status_code: status,
      duration_ms,
    },
    client: {
      address: socketAddress(c),
      ...(env.TRUSTED_PROXIES.length > 0 && { forwarded_for: forwardedChain(c) }),
      user_agent: c.req.header("user-agent"),
    },
    ...context,
    db,
    error,
  };

  const message = `${c.req.method} ${path} ${status} ${duration_ms}ms`;
  if (c.req.path === "/api/health") return logger.debug(line, message);

  const alwaysKeep =
    status >= 400 || error !== undefined || keep === true || durationMs >= SLOW_REQUEST_MS;
  if (!alwaysKeep && Math.random() >= env.LOG_SAMPLE_RATE) return;
  if (!alwaysKeep && env.LOG_SAMPLE_RATE < 1) line.sample_rate = env.LOG_SAMPLE_RATE;

  if (status >= 500) logger.error(line, message);
  else if (status >= 400) logger.warn(line, message);
  else logger.info(line, message);
}

export function handlerRoute<E extends Env, P extends string, I extends Input>(
  c: Context<E, P, I>,
): string {
  const routes = matchedRoutes(c);
  const responded = routes[c.req.routeIndex];
  const headedFor = routes
    .slice(c.req.routeIndex + 1)
    .find((route) => route.method !== "ALL" && route.path.startsWith("/api"));
  const route = responded?.method === "ALL" && headedFor ? headedFor : responded;
  return route?.path ?? c.req.path;
}
