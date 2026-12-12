import { useEffect, useRef, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

import { provideNewVersionCheck } from "@/lib/new-version.ts";
import { browserNewVersionWorker, browserVersionSwitchPage } from "@/lib/new-version-worker.ts";
import { createVersionSwitch, type VersionSwitch } from "@/lib/version-switch.ts";

// An app left open for days still hears about new versions. Phones pause this timer while the app
// is in the background, so it also checks each time the app comes back to the front.
const NEW_VERSION_CHECK_INTERVAL = Temporal.Duration.from({ hours: 1 });

/**
 * Registers the service worker and passes the page's events to the version switch
 * (`lib/version-switch.ts`), which decides when to move to a new version. Also lets the What's new
 * page check by hand.
 */
export function NewVersionSwitch() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [versionSwitch, setVersionSwitch] = useState<VersionSwitch | null>(null);
  // The plugin keeps the callbacks it was first given, so they reach the switch through a ref
  const tookOver = useRef<() => void>(() => {});
  const {
    needRefresh: [needRefresh],
  } = useRegisterSW({
    onRegisteredSW(_url, registered) {
      if (!registered) return;
      const created = createVersionSwitch(
        browserNewVersionWorker(registered),
        browserVersionSwitchPage,
      );
      tookOver.current = () => created.tookOver();
      setRegistration(registered);
      setVersionSwitch(created);
    },
    // The new version took over. Left to itself the plugin reloads here, also when another tab
    // switched: the switch decides instead
    onNeedReload() {
      tookOver.current();
    },
  });

  useNewVersionChecks(registration);
  useVersionSwitchEvents(versionSwitch);
  useEffect(() => {
    if (versionSwitch && needRefresh) versionSwitch.newVersionWaiting();
  }, [versionSwitch, needRefresh]);

  return null;
}

/** Asks the server for a new version every hour and whenever the app comes back to the front */
function useNewVersionChecks(registration: ServiceWorkerRegistration | null) {
  useEffect(() => {
    if (!registration) return undefined;
    // Offline or the server is down: the next check will do
    const check = () => void registration.update().catch(() => {});
    const timer = setInterval(check, NEW_VERSION_CHECK_INTERVAL.total("milliseconds"));
    // An installed app is rarely reloaded: reopening it on a phone resumes the page as it was
    const checkWhenVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", checkWhenVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", checkWhenVisible);
    };
  }, [registration]);
}

/** Tells the switch when the app goes away, comes back and is touched, and offers checking by hand */
function useVersionSwitchEvents(versionSwitch: VersionSwitch | null) {
  useEffect(() => {
    if (!versionSwitch) return undefined;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") versionSwitch.hidden();
      else versionSwitch.shown();
    };
    const onTouch = () => versionSwitch.touched();
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("pointerdown", onTouch, true);
    document.addEventListener("keydown", onTouch, true);
    const takeBack = provideNewVersionCheck((onDownload) => versionSwitch.checkByHand(onDownload));
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("pointerdown", onTouch, true);
      document.removeEventListener("keydown", onTouch, true);
      takeBack();
    };
  }, [versionSwitch]);
}
