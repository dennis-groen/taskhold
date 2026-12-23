// Tells open live-update streams (live.service.ts) that something changed, through Postgres
// LISTEN/NOTIFY, so a change made through any API instance reaches people connected to any other.
//
// A change says only which part of the app changed and for whom, never what: apps refetch through
// the normal endpoints, which check who may see what.
import { sql } from "drizzle-orm";
import { Client } from "pg";

import { db, type Executor } from "../../db/db.ts";
import { env } from "../../env.ts";
import { logger } from "../../lib/logger.ts";
import { describeError } from "../../lib/wide-event.ts";
import { TOPICS, type Topic } from "./live-topics.ts";

const CHANNEL = "taskhold_changes";
const RECONNECT_DELAY = Temporal.Duration.from({ seconds: 2 });

/** Who should hear about a change: everyone in a household, or one person on all their devices */
export type LiveChange =
  | { householdId: string; topic: Topic }
  | { userId: string; topic: Topic }
  // The account was deleted: its streams close
  | { userId: string; topic: "account" };

export type FeedEvent =
  | { type: "change"; change: LiveChange }
  // The feed lost its database connection for a while and changes may have been missed
  | { type: "resync" }
  // The server is shutting down
  | { type: "close" };

/**
 * Announces a change. Given a transaction, Postgres only delivers it if and when the transaction
 * commits, so nobody refetches before the change is visible or hears about one rolled back.
 * Failing to announce doesn't fail the change: apps still refetch on focus and reconnect.
 */
export function announce(change: LiveChange, executor?: Executor): Promise<void> {
  return announceAll([change], executor);
}

/** Announces several changes, as announce() does, in one query */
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
    // Inside a transaction the error aborts it, so let the caller roll back
    if (executor !== db) throw err;
    logger.warn({ error: describeError(err), changes }, "Couldn't announce a change");
  }
}

type Listener = (event: FeedEvent) => void;

const listeners = new Set<Listener>();
let client: Client | null = null;
let connecting: Promise<void> | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;
// Set while the feed isn't listening, so listeners hear that they may have missed changes
let missedChanges = false;
let stopped = false;

/**
 * Calls `listener` for every change from now on. Resolves once the feed is listening, so nothing
 * announced after that is missed. Returns the function that stops listening.
 */
export async function watch(listener: Listener): Promise<() => void> {
  listeners.add(listener);
  await ensureListening();
  return () => listeners.delete(listener);
}

/** For shutdown and tests: tells every listener to close, and lets go of the connection */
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
  // Nobody listening: the next watch() connects again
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
