import { WebPushError, sendNotification, setVapidDetails } from "web-push";

import { env } from "../env.ts";
import { logger } from "./logger.ts";
import { describeError } from "./wide-event.ts";

export const pushConfigured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

const appUrl = new URL(env.BETTER_AUTH_URL);
const subject =
  env.VAPID_SUBJECT ??
  (appUrl.protocol === "https:" ? appUrl.origin : "mailto:reminders@localhost");

if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
  setVapidDetails(subject, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
}

export type PushTarget = { endpoint: string; p256dh: string; auth: string };

export type PushMessage = {
  title: string;
  body: string;
  url: string;
  tag: string;
  renotify?: boolean;
};

export type PushResult = "sent" | "gone" | "refused" | "failed";

export type SendPush = (target: PushTarget, message: PushMessage) => Promise<PushResult>;

const WORTH_ANOTHER_TRY = new Set([408, 429]);
const TIME_TO_LIVE = Temporal.Duration.from({ hours: 12 });
const TIMEOUT = Temporal.Duration.from({ seconds: 10 });
const DEADLINE = Temporal.Duration.from({ seconds: 20 });

class DeadlineExceeded extends Error {
  constructor() {
    super(`The push service didn't answer within ${DEADLINE.total("seconds")} seconds`);
  }
}

async function withDeadline<T>(promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DeadlineExceeded()), DEADLINE.total("milliseconds"));
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export const sendPush: SendPush = async (target, message) => {
  try {
    await withDeadline(
      sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        JSON.stringify(message),
        { TTL: TIME_TO_LIVE.total("seconds"), timeout: TIMEOUT.total("milliseconds") },
      ),
    );
    return "sent";
  } catch (err) {
    if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) {
      return "gone";
    }
    const host = URL.parse(target.endpoint)?.host;
    logger.warn({ error: describeError(err), push_host: host }, "Couldn't send a push message");
    return err instanceof WebPushError && isRefusal(err.statusCode) ? "refused" : "failed";
  }
};

function isRefusal(statusCode: number): boolean {
  return statusCode >= 400 && statusCode < 500 && !WORTH_ANOTHER_TRY.has(statusCode);
}
