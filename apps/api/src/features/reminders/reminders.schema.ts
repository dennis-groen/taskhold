import { z } from "zod";

const PUSH_HOSTS = ["fcm.googleapis.com", "android.googleapis.com"];
const PUSH_HOST_SUFFIXES = [".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com"];

// "https://evil.example;.push.apple.com" passed a suffix check and then connected to evil.example.
const PLAIN_HOSTNAME = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

export function isPushService(endpoint: string): boolean {
  const url = URL.parse(endpoint);
  if (url?.protocol !== "https:" || url.port !== "") return false;
  if (url.href !== endpoint || url.username !== "" || url.password !== "") return false;
  if (!PLAIN_HOSTNAME.test(url.hostname)) return false;
  return (
    PUSH_HOSTS.includes(url.hostname) ||
    PUSH_HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix))
  );
}

function isTimeZone(value: string): boolean {
  try {
    Temporal.Now.zonedDateTimeISO(value);
    return true;
  } catch {
    return false;
  }
}

const endpoint = z
  .string()
  .max(1024)
  .refine(isPushService, "This isn't a push service we can send to.");

const key = (max: number) =>
  z
    .string()
    .max(max)
    .regex(/^[\w-]+=*$/, "Not a valid key.");

export const subscribeBody = z.object({
  subscription: z.object({
    endpoint,
    keys: z.object({ p256dh: key(200), auth: key(64) }),
  }),
  timeZone: z.string().max(64).refine(isTimeZone, "Unknown time zone."),
});

export const unsubscribeBody = z.object({ endpoint: z.string().max(1024) });

export const settingsBody = z
  .object({
    remindAt: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 08:00.")
      .transform((value) => Temporal.PlainTime.from(value))
      .optional(),
    dailySummary: z.boolean().optional(),
    shoppingTrips: z.boolean().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Nothing to change.",
  });

export type SettingsInput = z.output<typeof settingsBody>;
export type SubscribeInput = z.infer<typeof subscribeBody>;
