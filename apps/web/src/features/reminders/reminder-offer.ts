import { remindsAbout } from "@taskhold/api/reminder-summary";

import type { PushDevice } from "./browser-push-device.ts";
import type { ReminderStatus } from "@taskhold/core/features/reminders/reminders.api.ts";

export type DeviceOffer = "install" | "ask";

type OfferedChore = { done: boolean; dueOn: string | null; assignee: { id: string } | null };

export async function deviceOffer(device: PushDevice): Promise<DeviceOffer | null> {
  try {
    const support = await device.support();
    if (support === "needs-install") return "install";
    if (support !== "ok" || device.permission() === "denied") return null;
    return (await device.subscription()) ? null : "ask";
  } catch {
    return null;
  }
}

export function hasChoreToRemind(chores: readonly OfferedChore[], viewerId: string): boolean {
  return chores.some((chore) => chore.dueOn !== null && remindsAbout(chore, viewerId));
}

export function offersReminders({
  dismissed,
  chores,
  viewerId,
  status,
}: {
  dismissed: boolean;
  chores: readonly OfferedChore[];
  viewerId: string;
  status: ReminderStatus | undefined;
}): boolean {
  if (dismissed || !status?.available || status.settings?.dailySummary === false) return false;
  return hasChoreToRemind(chores, viewerId);
}
