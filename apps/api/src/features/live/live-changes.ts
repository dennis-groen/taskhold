import { sql } from "drizzle-orm";
import { Client } from "pg";

import { db, type Executor } from "../../db/db.ts";
import { env } from "../../env.ts";
import { logger } from "../../lib/logger.ts";
import { describeError } from "../../lib/wide-event.ts";
import { TOPICS, type Topic } from "./live-topics.ts";

const CHANNEL = "taskhold_changes";
const RECONNECT_DELAY = Temporal.Duration.from({ seconds: 2 });

export type LiveChange =
  | { householdId: string; topic: Topic }
  | { userId: string; topic: Topic }
  | { userId: string; topic: "account" };

export type FeedEvent =
  | { type: "change"; change: LiveChange }
  | { type: "resync" }
  | { type: "close" };

export function announce(change: LiveChange, executor?: Executor): Promise<void> {
  return announceAll([change], executor);
}

export async function announceAll(
  changes: readonly LiveChange[],
  executor: Executor = db,
): Promise<void> {
  if (changes.length === 0) return;
  const payloads = sql.param(changes.map((change) => JSON.stringify(change)));
  try {
    await executor.execute(
      sql`select pg_notify(${CHANNEL}, payload) from unnest(${payloads}::text[]) as payload`,
    );
  } catch (err) {
    if (executor !== db) throw err;
    logger.warn({ error: describeError(err), changes }, "Couldn't announce a change");
  }
}

type Listener = (event: FeedEvent) => void;

const listeners = new Set<Listener>();
let client: Client | null = null;
let connecting: Promise<void> | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;
let missedChanges = false;
let stopped = false;

export async function watch(listener: Listener): Promise<() => void> {
  listeners.add(listener);
  await ensureListening();
  return () => listeners.delete(listener);
}

export async function stopFeed(): Promise<void> {
  stopped = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  for (const listener of listeners) listener({ type: "close" });
  listeners.clear();
  const current = client;
  client = null;
  await current?.end().catch(() => {});
}

function ensureListening(): Promise<void> {
  if (client) return Promise.resolve();
  connecting ??= connect().finally(() => {
    connecting = null;
  });
  return connecting;
}

async function connect(): Promise<void> {
  if (stopped) return;
  const candidate = new Client({ connectionString: env.DATABASE_URL });
  candidate.on("notification", (message) => {
    const change = parse(message.payload);
    if (!change) return;
    for (const listener of listeners) listener({ type: "change", change });
  });
  candidate.on("error", (err) => {
    logger.warn({ error: describeError(err) }, "Live changes lost their database connection");
    disconnected(candidate);
  });
  candidate.on("end", () => disconnected(candidate));

  try {
    await candidate.connect();
    await candidate.query(`LISTEN ${CHANNEL}`);
  } catch (err) {
    logger.warn({ error: describeError(err) }, "Live changes couldn't listen to the database");
    await candidate.end().catch(() => {});
    missedChanges = true;
    scheduleReconnect();
    return;
  }

  client = candidate;
  if (missedChanges) for (const listener of listeners) listener({ type: "resync" });
  missedChanges = false;
}

function disconnected(candidate: Client) {
  if (client !== candidate) return;
  client = null;
  missedChanges = true;
  void candidate.end().catch(() => {});
  scheduleReconnect();
}

function scheduleReconnect() {
  if (stopped || reconnectTimer || listeners.size === 0) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void ensureListening();
  }, RECONNECT_DELAY.total("milliseconds"));
}

function parse(payload: string | undefined): LiveChange | null {
  try {
    const value: unknown = JSON.parse(payload ?? "");
    if (typeof value !== "object" || value === null || !("topic" in value)) return null;
    if (value.topic === "account") {
      return "userId" in value && typeof value.userId === "string"
        ? { userId: value.userId, topic: "account" }
        : null;
    }
    const topic = TOPICS.find((candidate) => candidate === value.topic);
    if (!topic) return null;
    if ("householdId" in value && typeof value.householdId === "string") {
      return { householdId: value.householdId, topic };
    }
    if ("userId" in value && typeof value.userId === "string") {
      return { userId: value.userId, topic };
    }
    return null;
  } catch {
    return null;
  }
}
