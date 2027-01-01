import { createHmac, randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import type { ClientResponse } from "hono/client";
import { testClient } from "hono/testing";
import { afterAll, afterEach } from "vitest";

import { app } from "../src/app.ts";
import { env } from "../src/env.ts";
import { db, pool } from "../src/db/db.ts";
import { account, session, user } from "../src/features/auth/auth.table.ts";
import { reportTimeout } from "./timeout-report.ts";

afterAll(() => pool.end());
afterEach(reportTimeout);

export type TestUser = {
  id: string;
  name: string;
  cookie: string;
  api: ReturnType<typeof clientFor>;
};

export const anonymous = clientFor({});

export async function signUp(
  name = "Test Person",
  { googleId = randomUUID() }: { googleId?: string } = {},
): Promise<TestUser> {
  const id = randomUUID();
  const now = Temporal.Now.instant();
  await db.insert(user).values({
    id,
    name,
    email: `${id}@example.test`,
    emailVerified: true,
    createdAt: timestamp(now),
    updatedAt: timestamp(now),
  });
  await db.insert(account).values({
    id: randomUUID(),
    accountId: googleId,
    providerId: "google",
    userId: id,
    createdAt: timestamp(now),
    updatedAt: timestamp(now),
  });
  const cookie = await newSession(id);
  return { id, name, cookie, api: clientFor({ cookie }) };
}

async function newSession(userId: string): Promise<string> {
  const token = randomUUID();
  const now = Temporal.Now.instant();
  await db.insert(session).values({
    id: randomUUID(),
    token,
    userId,
    expiresAt: timestamp(now.add({ hours: 1 })),
    createdAt: timestamp(now),
    updatedAt: timestamp(now),
  });
  const signature = createHmac("sha256", env.BETTER_AUTH_SECRET).update(token).digest("base64");
  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

export async function signInAgain(person: TestUser): Promise<TestUser> {
  const cookie = await newSession(person.id);
  return { ...person, cookie, api: clientFor({ cookie }) };
}

export async function householdWith(owner: TestUser, ...members: TestUser[]) {
  const created = await owner.api.households.$post({ json: { name: "Test home" } });
  const { household } = await json(created, 201);
  for (const member of members) {
    const joined = await member.api.households.invites[":code"].accept.$post({
      param: { code: household.inviteCode },
    });
    await json(joined, 200);
  }
  return household;
}

export function utcToday(): Temporal.PlainDate {
  return Temporal.Now.plainDateISO("UTC");
}

type BodyFor<Response, Status extends number> =
  Response extends ClientResponse<infer Body, infer ResponseStatus>
    ? Status extends ResponseStatus
      ? Body
      : never
    : never;

export async function json<Response extends ClientResponse<unknown, number>, Status extends number>(
  response: Response,
  status: Status,
): Promise<BodyFor<Response, Status>>;
export async function json(
  response: { status: number; json(): Promise<unknown> },
  status: number,
): Promise<unknown> {
  const body: unknown = await response.json();
  if (response.status !== status) {
    throw new Error(`Expected ${status}, got ${response.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

export async function errorCode(
  response: { status: number; json(): Promise<unknown> },
  status: number,
): Promise<string> {
  const body: unknown = await response.json();
  if (response.status !== status) {
    throw new Error(`Expected ${status}, got ${response.status}: ${JSON.stringify(body)}`);
  }
  const error: unknown =
    typeof body === "object" && body !== null && "error" in body ? body.error : null;
  const code: unknown =
    typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  if (typeof code !== "string") throw new Error(`No error code in ${JSON.stringify(body)}`);
  return code;
}

function timestamp(instant: Temporal.Instant) {
  return sql`${instant.toString()}::timestamptz at time zone 'UTC'`;
}

export function clientFor(headers: Record<string, string>) {
  return testClient(app, undefined, undefined, {
    headers: { origin: new URL(env.BETTER_AUTH_URL).origin, ...headers },
  }).api;
}
