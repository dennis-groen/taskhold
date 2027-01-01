import { generateKeyPairSync, randomUUID, sign } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { app } from "../../app.ts";
import { db } from "../../db/db.ts";
import { env } from "../../env.ts";
import { signUp } from "../../../test/harness.ts";
import { account, session } from "./auth.table.ts";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";

const ORIGIN = new URL(env.BETTER_AUTH_URL).origin;

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function signInWithGoogle({ googleId, email }: { googleId: string; email: string }) {
  const now = Math.floor(Temporal.Now.instant().epochMilliseconds / 1000);
  const claims = {
    iss: "https://accounts.google.com",
    aud: env.GOOGLE_CLIENT_ID,
    sub: googleId,
    email,
    email_verified: true,
    name: "Someone",
    iat: now,
    exp: now + 600,
  };
  const unsigned = `${base64url({ alg: "RS256", kid: "test" })}.${base64url(claims)}`;
  const token = `${unsigned}.${sign("sha256", Buffer.from(unsigned), privateKey).toString("base64url")}`;
  return app.request("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ provider: "google", idToken: { token } }),
  });
}

const sessionsOf = (userId: string) => db.$count(session, eq(session.userId, userId));

beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string | URL | Request) => {
    const asked = url instanceof Request ? url.url : String(url);
    if (asked !== KEYS_URL) throw new Error(`Unexpected request to ${asked}`);
    const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test", alg: "RS256", use: "sig" };
    return Response.json({ keys: [jwk] });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("signing in with Google", () => {
  it("opens the account of the same Google account, even once its address has changed", async () => {
    const googleId = randomUUID();
    const person = await signUp("Sam", { googleId });
    const before = await sessionsOf(person.id);

    const response = await signInWithGoogle({ googleId, email: `${randomUUID()}@example.test` });

    expect(response.status).toBe(200);
    expect(await sessionsOf(person.id)).toBe(before + 1);
  });

  it("makes an account for someone new", async () => {
    const googleId = randomUUID();
    const response = await signInWithGoogle({ googleId, email: `${randomUUID()}@example.test` });
    expect(response.status).toBe(200);
    expect(await db.$count(account, eq(account.accountId, googleId))).toBe(1);
  });

  it("doesn't let another Google account in because it has the same address now", async () => {
    const person = await signUp("Previous owner of the address");
    const before = await sessionsOf(person.id);
    const googleId = randomUUID();

    const response = await signInWithGoogle({ googleId, email: `${person.id}@example.test` });

    expect(response.status).toBe(401);
    expect(await sessionsOf(person.id)).toBe(before);
    expect(await db.$count(account, eq(account.accountId, googleId))).toBe(0);
  });
});

const cookiesOf = (response: Response) =>
  response.headers.getSetCookie().map((cookie) => cookie.split(";")[0] ?? "");

describe("an app that keeps the session itself", () => {
  it("can write with the session it was given, until it signs out", async () => {
    const signedIn = await signInWithGoogle({
      googleId: randomUUID(),
      email: `${randomUUID()}@example.test`,
    });
    const headers = {
      "content-type": "application/json",
      origin: ORIGIN,
      cookie: cookiesOf(signedIn).join("; "),
    };
    const makeHousehold = () =>
      app.request("/api/households", {
        method: "POST",
        headers,
        body: JSON.stringify({ name: "Home" }),
      });

    expect((await makeHousehold()).status).toBe(201);

    const signedOut = await app.request("/api/auth/sign-out", {
      method: "POST",
      headers,
      body: "{}",
    });
    expect(signedOut.status).toBe(200);
    expect(signedOut.headers.getSetCookie()).toContainEqual(
      expect.stringMatching(/session_token=;.*Max-Age=0/),
    );
    expect((await makeHousehold()).status).toBe(401);
  });
});
