import type { QueryClient } from "@tanstack/react-query";

import { keepForOffline, keptForOffline } from "../../lib/offline-cache.ts";

import { fetchCurrentHousehold, type Household } from "./households.api.ts";

export type OpenHousehold = {
  id: string;
  name: string;
  members: { id: string; name: string; image: string | null }[];
  whole: Household | null;
  offline: boolean;
};

type SavedHousehold = {
  id: string;
  name: string;
  members: { id: string; name: string; image: null }[];
};

export async function openHousehold(
  queryClient: QueryClient,
  open: { householdId: string; offline: boolean; unconfirmed: boolean },
  alongside?: () => Promise<unknown>,
): Promise<OpenHousehold | null> {
  if (open.offline || open.unconfirmed) {
    const saved = savedOnDevice(queryClient);
    if (saved?.id === open.householdId) return { ...saved, whole: null, offline: open.offline };
    if (open.offline) return null;
  }
  const [household] = await Promise.all([
    fetchCurrentHousehold(),
    alongside?.().catch(() => undefined),
  ]);
  keepForOffline(queryClient, "household", summary(household));
  return {
    id: household.id,
    name: household.name,
    members: household.members.map(({ id, name, image }) => ({ id, name, image })),
    whole: household,
    offline: false,
  };
}

function summary(household: Household): SavedHousehold {
  return {
    id: household.id,
    name: household.name,
    members: household.members.map(({ id, name }) => ({ id, name, image: null })),
  };
}

function savedOnDevice(queryClient: QueryClient): SavedHousehold | null {
  const kept = keptForOffline(queryClient, "household");
  if (!isRecord(kept) || typeof kept.id !== "string" || typeof kept.name !== "string") return null;
  if (!Array.isArray(kept.members)) return null;
  const members: SavedHousehold["members"] = [];
  for (const member of kept.members) {
    if (!isRecord(member) || typeof member.id !== "string" || typeof member.name !== "string") {
      return null;
    }
    members.push({ id: member.id, name: member.name, image: null });
  }
  return { id: kept.id, name: kept.name, members };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
