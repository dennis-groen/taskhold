import {
  DetailedError,
  hcWithType,
  parseResponse,
  type ApiErrorBody,
  type Client,
} from "@taskhold/api/client";

import { platform } from "./platform.ts";

export const api: Client["api"] = hcWithType("/", {
  fetch: (path: string, init?: RequestInit) => platform().fetch(path, init),
}).api;

export function pathParam(value: string): string {
  return encodeURIComponent(value);
}

export { parseResponse };
export type { InferRequestType, InferResponseType } from "@taskhold/api/client";

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "object" &&
    value.error !== null &&
    "code" in value.error &&
    typeof value.error.code === "string" &&
    "message" in value.error &&
    typeof value.error.message === "string"
  );
}

function errorBody(error: unknown): ApiErrorBody | null {
  if (!(error instanceof DetailedError)) return null;
  const detail: unknown = error.detail;
  const body =
    typeof detail === "object" && detail !== null && "data" in detail ? detail.data : null;
  return isApiErrorBody(body) ? body : null;
}

export function errorCode(error: unknown): string | null {
  return errorBody(error)?.error.code ?? null;
}

export function errorMessage(error: unknown, fallback: string): string {
  return errorBody(error)?.error.message ?? fallback;
}

const SAYS_DOWN = new Set([502, 503, 504]);

export function isUnreachable(error: unknown): boolean {
  if (error instanceof DetailedError) {
    return typeof error.statusCode === "number" && SAYS_DOWN.has(error.statusCode);
  }
  return error instanceof TypeError;
}

const TRIES_WHILE_SERVER_FAILS = 50;

export function shouldSendAgain(error: unknown, countServerFailure: () => number): boolean {
  if (isUnreachable(error)) return true;
  return serverFailed(error) && countServerFailure() <= TRIES_WHILE_SERVER_FAILS;
}

function serverFailed(error: unknown): boolean {
  if (!(error instanceof DetailedError) || typeof error.statusCode !== "number") return false;
  const proxyTooBusy = error.statusCode === 429 && errorCode(error) === null;
  return error.statusCode >= 500 || proxyTooBusy;
}
