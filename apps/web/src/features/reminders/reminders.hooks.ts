import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { browserPushDevice } from "./browser-push-device.ts";
import * as notifications from "./device-notifications.ts";
import type { DeviceState, FirstTap } from "./device-notifications.ts";

export type { DeviceState } from "./device-notifications.ts";

/** This phone's notifications: its state, what tapping on does, and turning them on or off */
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
    turnOn: async () =>
      setState(await notifications.turnOn(browserPushDevice, publicKey, queryClient)),
    turnOff: async () => setState(await notifications.turnOff(browserPushDevice)),
  };
}

/** The reminder settings' writes. Each throws an Error saying what to tell the person. */
export function useReminderSettings() {
  const queryClient = useQueryClient();
  return {
    saveChoice: (changes: { dailySummary: boolean } | { shoppingTrips: boolean }) =>
      notifications.saveChoice(queryClient, changes),
    saveTime: (value: string) => notifications.saveTime(queryClient, value),
    sendTest: notifications.sendTest,
  };
}
