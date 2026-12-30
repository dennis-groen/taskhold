import type { Executor, Transaction } from "../../db/db.ts";
import { annotate } from "../../lib/wide-event.ts";
import { getIP } from "better-auth/api";

import * as authRepo from "./auth.repo.ts";
import { auth, type Session } from "./auth.ts";

export async function getSession(headers: Headers): Promise<Session | null> {
  const session = await auth.api.getSession({ headers });
  if (session) annotate("user", { id: session.user.id });
  return session;
}

export function clientIpOf(headers: Headers): string | null {
  return getIP(headers, auth.options);
}

export function isAnonymous(userId: string, executor?: Executor): Promise<boolean> {
  return authRepo.isAnonymous(userId, executor);
}

export async function signInAnonymously(
  headers: Headers,
): Promise<{ userId: string; cookies: string[] }> {
  const response = await auth.api.signInAnonymous({ headers, asResponse: true });
  if (!response.ok) throw new Error(`Anonymous sign-in failed with ${response.status}`);
  const body: unknown = await response.json();
  const userId =
    typeof body === "object" && body !== null && "user" in body && isRecord(body.user)
      ? body.user.id
      : undefined;
  if (typeof userId !== "string") throw new Error("Anonymous sign-in returned no user");
  return { userId, cookies: response.headers.getSetCookie() };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function deleteUser(userId: string, tx: Transaction): Promise<boolean> {
  return authRepo.deleteUser(userId, tx);
}

export async function signInIdentityOf(userId: string, executor?: Executor): Promise<string> {
  const first = await authRepo.findFirstAccount(userId, executor);
  return first ? `${first.providerId}:${first.accountId}` : `user:${userId}`;
}

export function endOtherSessions(
  userId: string,
  keepSessionId: string,
  tx: Transaction,
): Promise<number> {
  return authRepo.deleteOtherSessions(userId, keepSessionId, tx);
}
