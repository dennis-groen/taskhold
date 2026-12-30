import { z } from "zod";

const optionalString = () =>
  z
    .string()
    .trim()
    .optional()
    .transform((value) => value || undefined);

const KEY_HINT = "Use 32 random bytes in base64 (openssl rand -base64 32)";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.url(),
    BETTER_AUTH_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32, "Use at least 32 characters (pnpm exec auth secret)"),
    DATA_ENCRYPTION_KEY: z
      .base64(KEY_HINT)
      .transform((value) => Buffer.from(value, "base64"))
      .refine((key) => key.length === 32, KEY_HINT),
    GOOGLE_CLIENT_ID: z.string().min(1),
    GOOGLE_CLIENT_SECRET: z.string().min(1),
    TRUSTED_PROXIES: z
      .string()
      .default("")
      .transform((value) =>
        value
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
      ),
    WEB_ROOT: z.string().min(1).optional(),
    VAPID_PUBLIC_KEY: optionalString(),
    VAPID_PRIVATE_KEY: optionalString(),
    VAPID_SUBJECT: optionalString(),
    DEMO_MODE: z
      .enum(["true", "false", ""])
      .default("false")
      .transform((value) => value === "true"),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    LOG_FORMAT: z.enum(["json", "pretty"]).optional(),
    LOG_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(1),
    SENTRY_DSN: optionalString(),
    SENTRY_ENVIRONMENT: optionalString(),
    SENTRY_RELEASE: optionalString(),
    APP_COMMIT: optionalString(),
  })
  .refine((value) => !(value.NODE_ENV === "production" && value.LOG_FORMAT === "pretty"), {
    path: ["LOG_FORMAT"],
    message: "pretty is for development only; use json in production",
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Invalid environment variables:\n${z.prettifyError(parsed.error)}`);
}

export const env = {
  ...parsed.data,
  LOG_FORMAT:
    parsed.data.LOG_FORMAT ?? (parsed.data.NODE_ENV === "development" ? "pretty" : "json"),
};
