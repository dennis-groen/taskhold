import { useQuery } from "@tanstack/react-query";

import { BellIcon, BellSlashIcon } from "@/components/icons.ts";
import { SettingLink } from "@/components/layout/SettingRow.tsx";

import { useDeviceReminders, type DeviceState } from "../reminders.hooks.ts";
import { reminderStatusQuery } from "@taskhold/core/features/reminders/reminders.queries.ts";

const VALUE: Record<DeviceState, string | undefined> = {
  loading: undefined,
  unsupported: "Off",
  "needs-install": "Off",
  blocked: "Blocked",
  off: "Off",
  on: "On",
};

export function NotificationsLink() {
  const { data: status, isError, fetchStatus } = useQuery(reminderStatusQuery());
  if (status && !status.available) return null;
  if (!status) {
    return (
      <Row value={fetchStatus === "paused" ? "Offline" : isError ? "Unavailable" : undefined} />
    );
  }
  return <DeviceRow publicKey={status.publicKey} />;
}

function DeviceRow({ publicKey }: { publicKey: string | null }) {
  const { state } = useDeviceReminders(publicKey);
  return <Row value={VALUE[state]} on={state === "on" || state === "loading"} />;
}

function Row({ value, on = true }: { value?: string; on?: boolean }) {
  return (
    <SettingLink
      to="/household/notifications"
      icon={on ? BellIcon : BellSlashIcon}
      title="Notifications"
      sub="Daily reminder and shopping trips"
      value={value}
    />
  );
}
