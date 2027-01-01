import { noTransaction } from "../../db/db.ts";
import { annotate } from "../../lib/wide-event.ts";
import { watch, type FeedEvent } from "./live-changes.ts";
import { tooManyStreams } from "./live.errors.ts";
import type { Topic } from "./live-topics.ts";
import { findMembership } from "../households/households.service.ts";

export const MAX_STREAMS_PER_USER = 10;

const activeStreams = new Map<string, number>();

export type LiveMessage = Topic | "resync";

export async function followChanges(
  userId: string,
  { send, close }: { send: (message: LiveMessage) => void; close: () => void },
): Promise<() => void> {
  const current = activeStreams.get(userId) ?? 0;
  if (current >= MAX_STREAMS_PER_USER) {
    annotate("live", { active_streams: current });
    throw tooManyStreams();
  }
  const active = current + 1;
  activeStreams.set(userId, active);
  annotate("live", { active_streams: active });

  let released = false;
  const releaseSlot = () => {
    if (released) return;
    released = true;
    const remaining = (activeStreams.get(userId) ?? 1) - 1;
    if (remaining <= 0) activeStreams.delete(userId);
    else activeStreams.set(userId, remaining);
  };

  let householdId: string | null = null;
  const refreshMembership = async () => {
    householdId = (await findMembership(userId, noTransaction))?.id ?? null;
  };

  let queue = Promise.resolve();
  const handle = (event: FeedEvent) => {
    queue = queue.then(() => route(event)).catch(close);
  };

  async function route(event: FeedEvent) {
    if (event.type === "close") return close();
    if (event.type === "resync") {
      await refreshMembership();
      return send("resync");
    }
    const { change } = event;
    if ("householdId" in change) {
      if (change.householdId === householdId) send(change.topic);
      return;
    }
    if (change.userId !== userId) return;
    if (change.topic === "account") return close();
    if (change.topic === "household") await refreshMembership();
    send(change.topic);
  }

  let stopWatch: (() => void) | null = null;
  try {
    stopWatch = await watch(handle);
    queue = queue.then(refreshMembership);
    await queue;
  } catch (err) {
    stopWatch?.();
    releaseSlot();
    throw err;
  }

  return () => {
    if (released) return;
    stopWatch();
    releaseSlot();
  };
}
