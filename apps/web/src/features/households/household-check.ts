// The household that household pages open with: the copy on the device, so lists, chores and
// to-dos can open without waiting for the API, or the whole household from the API, saved for
// next time. The counterpart of auth's viewer-check.ts for "who is signed in".
import type { QueryClient } from "@tanstack/react-query";

import { keepForOffline, keptForOffline } from "@/lib/offline-cache.ts";

import { fetchCurrentHousehold, type Household } from "./households.api.ts";

/**
 * The household pages open with. `id`, `name` and `members` are there however it opened; pages that
 * need more (roles, the invite code) read `whole`.
 */
export type OpenHousehold = {
  id: string;
  name: string;
  members: { id: string; name: string; image: string | null }[];
  /** The whole household from the API (roles, invite code); null when opened from the device */
  whole: Household | null;
  /** Opened from the device because there is no connection (else: from the device while the API is asked) */
  offline: boolean;
};

/**
 * What's kept on the device of a household: its name and who is in it. Never the invite code, and
 * no pictures: they wouldn't load offline anyway, so faces show initials instead.
 */
type SavedHousehold = {
  id: string;
  name: string;
  members: { id: string; name: string; image: null }[];
};

/**
 * The household to open pages with: the copy on the device when offline or while the API is asked
 * (`unconfirmed`), else the API's, which it saves for next time (never the invite code).
 * `alongside` runs at the same time as the API call; its failure is ignored.
 * Null when offline with no copy of this household saved.
 */
export async function openHousehold(
  queryClient: QueryClient,
  open: { householdId: string; offline: boolean; unconfirmed: boolean },
  alongside?: () => Promise<unknown>,
): Promise<OpenHousehold | null> {
  if (open.offline || open.unconfirmed) {
    // Once the API answers who is signed in, pages load again with the whole household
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

/** The copy kept on the device, if it has the shape `summary` saves; anything else counts as none */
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
