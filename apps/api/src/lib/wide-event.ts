import { AsyncLocalStorage } from "node:async_hooks";

import { DrizzleQueryError } from "drizzle-orm/errors";
import { HTTPException } from "hono/http-exception";

import { AppError } from "./errors.ts";

export type WideEvent = {
  request_id: string;
  db: { queries: number };
  error?: ErrorDescription;
  keep?: boolean;
  [group: string]: unknown;
};

export type ErrorDescription = {
  type: string;
  message: string;
  kind?: string;
  code?: string;
  stack?: string;
  cause?: ErrorDescription;
  [detail: string]: unknown;
};

const storage = new AsyncLocalStorage<WideEvent>();

export function startEvent<T>(requestId: string, work: (event: WideEvent) => Promise<T>) {
  const event: WideEvent = { request_id: requestId, db: { queries: 0 } };
  return storage.run(event, () => work(event));
}

export function currentEvent(): WideEvent | undefined {
  return storage.getStore();
}

export function annotate(group: string, fields: Record<string, unknown>): void {
  const event = storage.getStore();
  if (!event) return;
  const existing = event[group];
  event[group] =
    typeof existing === "object" && existing !== null ? { ...existing, ...fields } : fields;
}

export function keepEvent(): void {
  const event = storage.getStore();
  if (event) event.keep = true;
}

export function appendToEvent(group: string, list: string, item: unknown): boolean {
  const event = storage.getStore();
  if (!event) return false;
  const fields = event[group];
  const existing: unknown =
    typeof fields === "object" && fields !== null ? Reflect.get(fields, list) : [];
  const items: unknown[] = Array.isArray(existing) ? existing : [];
  annotate(group, { [list]: [...items, item] });
  return true;
}

export function recordError(err: unknown): void {
  const event = storage.getStore();
  if (event) event.error = describeError(err);
}

export function countQuery(): void {
  const event = storage.getStore();
  if (event) event.db.queries++;
}

export function describeError(err: unknown): ErrorDescription {
  if (err instanceof AppError) {
    return { type: "AppError", kind: err.kind, code: err.code, message: err.message };
  }
  if (err instanceof HTTPException) {
    return { type: "HTTPException", message: err.message, status: err.status };
  }
  if (err instanceof DrizzleQueryError) {
    return {
      type: "DrizzleQueryError",
      message: "Database query failed",
      query: err.query,
      stack: stackFrames(err),
      ...(err.cause !== undefined && { cause: describeError(err.cause) }),
    };
  }
  if (err instanceof Error) {
    return {
      type: err.constructor.name || err.name,
      message: err.message,
      ...errorCodeFields(err),
      stack: stackFrames(err),
      ...(err.cause !== undefined && { cause: describeError(err.cause) }),
    };
  }
  return { type: typeof err, message: String(err) };
}

function stackFrames(err: Error): string | undefined {
  const frames = err.stack
    ?.split("\n")
    .filter((line) => line.trimStart().startsWith("at "))
    .join("\n");
  return frames || undefined;
}

function errorCodeFields(err: Error): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const key of ["code", "severity", "table", "column", "constraint", "routine"]) {
    const value: unknown = Reflect.get(err, key);
    if (typeof value === "string") fields[key] = value;
  }
  return fields;
}
