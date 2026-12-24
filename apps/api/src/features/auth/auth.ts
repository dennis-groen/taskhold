import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";
import { anonymous } from "better-auth/plugins";

import { env } from "../../env.ts";
import { db } from "../../db/db.ts";
import * as schema from "../../db/schema.ts";
import { logger } from "../../lib/logger.ts";
import { appendToEvent, describeError, keepEvent } from "../../lib/wide-event.ts";

// Better Auth endpoints the app doesn't use. Each one is surface someone could call directly,
// e.g. /update-user would let anyone replace their Google name and avatar with arbitrary values
// that other members then load. Re-enable one here when a feature needs it.
const UNUSED_ENDPOINTS = [
  "/account-info",
  "/change-email",
  "/change-password",
  // The demo's anonymous accounts: only POST /api/demo makes one (it seeds the demo and limits how
  // many), and the demo feature deletes them
  "/delete-anonymous-user",
  "/delete-user",
  "/delete-user/callback",
  "/get-access-token",
  "/link-social",
  "/list-accounts",
  "/list-sessions",
  "/refresh-token",
  "/request-password-reset",
  "/reset-password",
  "/revoke-other-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/send-verification-email",
  "/sign-in/anonymous",
  "/sign-in/email",
  "/sign-up/email",
  "/unlink-account",
  "/update-session",
  "/update-user",
  "/verify-email",
  "/verify-password",
];

const authLogger = logger.child({ component: "better-auth" });

// Over https the cookies get the __Host- prefix rather than Better Auth's default __Secure-. Browsers
// only accept a __Host- cookie that is Secure, has Path=/ and no Domain, so a page on another
// subdomain of the same site can't plant its own session or OAuth state cookie under our name.
// Better Auth adds __Secure- itself unless useSecureCookies is false, and then leaves out Secure,
// which defaultCookieAttributes puts back. Plain http (local development) keeps the default names.
const hostOnlyCookies = new URL(env.BETTER_AUTH_URL).protocol === "https:";

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  socialProviders: {
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    },
  },
  disabledPaths: UNUSED_ENDPOINTS,
  // Google's access, refresh and ID tokens are stored encrypted with the secret, so a database
  // dump doesn't give anyone a way into people's Google accounts. Ones stored before this stay
  // readable until the next sign-in replaces them.
  account: {
    encryptOAuthTokens: true,
    // A person is their Google account, never their email address: an address can pass to someone
    // else (a company mailbox, a domain that lapsed), and Better Auth would let whoever has it now
    // into the last owner's account.
    accountLinking: { disableImplicitLinking: true },
  },
  plugins: [
    // Throwaway accounts for the demo (features/demo). Signing in with Google from one starts a
    // real account and leaves the demo to its cleanup, rather than deleting it here: Better Auth's
    // own delete would skip the demo household and its housemates.
    anonymous({
      emailDomainName: "demo.invalid",
      generateName: () => "Alex",
      disableDeleteAnonymousUser: true,
    }),
  ],
  // On regardless of NODE_ENV (Better Auth's default is production only). Requests are keyed by
  // the client IP that auth.routes.ts puts in X-Forwarded-For.
  rateLimit: { enabled: env.NODE_ENV !== "test" },
  advanced: {
    ipAddress: { trustedProxies: env.TRUSTED_PROXIES },
    ...(hostOnlyCookies && {
      useSecureCookies: false,
      cookiePrefix: "__Host-taskhold",
      defaultCookieAttributes: { secure: true, path: "/" },
    }),
  },
  // During a request its messages go on the request's wide event (auth.logs), otherwise on a line
  // of their own. Only errors among the extra arguments are kept: others can be provider
  // responses with tokens in them.
  logger: {
    level: "info",
    log: (level, message, ...args) => {
      const errors = args.filter((arg) => arg instanceof Error).map(describeError);
      const entry = { level, message, ...(errors.length > 0 && { errors }) };
      // A failed OAuth callback still answers with a redirect, so its status looks fine
      if (level === "warn" || level === "error") keepEvent();
      if (!appendToEvent("auth", "logs", entry)) authLogger[level](entry, message);
    },
  },
});

export type Session = typeof auth.$Infer.Session;
