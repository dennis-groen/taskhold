import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { browserPushDevice } from "./browser-push-device.ts";
import * as notifications from "./device-notifications.ts";
import type { DeviceState, FirstTap } from "./device-notifications.ts";

export type { DeviceState } from "./device-notifications.ts";

export function useDeviceReminders(publicKey: string | null) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<DeviceState>("loading");

  useEffect(() => {
    let cancelled = false;
    void notifications.deviceState(browserPushDevice, publicKey, queryClient).then((next) => {
      if (!cancelled) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [publicKey, queryClient]);

  return {
    state,
    firstTap: (): FirstTap => notifications.firstTap(browserPushDevice, state),
    turnOn: async () => {
      const next = await notifications.turnOn(browserPushDevice, publicKey, queryClient);
      setState(next);
      return next;
    },
    turnOff: async () => setState(await notifications.turnOff(browserPushDevice)),
  };
}

export function useReminderSettings() {
  const queryClient = useQueryClient();
  return {
    saveChoice: (changes: { dailySummary: boolean } | { shoppingTrips: boolean }) =>
      notifications.saveChoice(queryClient, changes),
    saveTime: (value: string) => notifications.saveTime(queryClient, value),
    sendTest: notifications.sendTest,
  };
}
