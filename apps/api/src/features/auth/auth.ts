import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";
import { anonymous } from "better-auth/plugins";

import { env } from "../../env.ts";
import { db } from "../../db/db.ts";
import * as schema from "../../db/schema.ts";
import { logger } from "../../lib/logger.ts";
import { appendToEvent, describeError, keepEvent } from "../../lib/wide-event.ts";

const UNUSED_ENDPOINTS = [
  "/account-info",
  "/change-email",
  "/change-password",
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
  account: {
    encryptOAuthTokens: true,
    accountLinking: { disableImplicitLinking: true },
  },
  plugins: [
    anonymous({
      emailDomainName: "demo.invalid",
      generateName: () => "Alex",
      disableDeleteAnonymousUser: true,
    }),
  ],
  rateLimit: { enabled: env.NODE_ENV !== "test" },
  advanced: {
    ipAddress: { trustedProxies: env.TRUSTED_PROXIES },
    ...(hostOnlyCookies && {
      useSecureCookies: false,
      cookiePrefix: "__Host-taskhold",
      defaultCookieAttributes: { secure: true, path: "/" },
    }),
  },
  logger: {
    level: "info",
    log: (level, message, ...args) => {
      const errors = args.filter((arg) => arg instanceof Error).map(describeError);
      const entry = { level, message, ...(errors.length > 0 && { errors }) };
      if (level === "warn" || level === "error") keepEvent();
      if (!appendToEvent("auth", "logs", entry)) authLogger[level](entry, message);
    },
  },
});

export type Session = typeof auth.$Infer.Session;
