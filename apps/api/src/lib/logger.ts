import { hostname } from "node:os";

import { pino, stdTimeFunctions, type DestinationStream } from "pino";

import { env } from "../env.ts";
import { currentEvent } from "./wide-event.ts";

const destination: DestinationStream | undefined =
  env.LOG_FORMAT === "pretty"
    ? (await import("pino-pretty")).default({
        sync: true,
        ignore: "hostname,service,env",
        translateTime: "SYS:HH:MM:ss.l",
      })
    : undefined;

export const logger = pino(
  {
    level: env.LOG_LEVEL,
    base: { service: "taskhold-api", env: env.NODE_ENV, hostname: hostname() },
    timestamp: stdTimeFunctions.isoTime,
    ...(env.LOG_FORMAT === "json" && { formatters: { level: (label) => ({ level: label }) } }),
    mixin: () => {
      const event = currentEvent();
      return event ? { request_id: event.request_id } : {};
    },
  },
  destination,
);
