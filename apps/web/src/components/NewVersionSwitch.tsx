import { useEffect, useRef, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

import { announceNewVersion, provideNewVersionCheck } from "@/lib/new-version.ts";
import { browserNewVersionWorker, browserVersionSwitchPage } from "@/lib/new-version-worker.ts";
import { createVersionSwitch, type VersionSwitch } from "@/lib/version-switch.ts";

const NEW_VERSION_CHECK_INTERVAL = Temporal.Duration.from({ hours: 1 });

export function NewVersionSwitch() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [versionSwitch, setVersionSwitch] = useState<VersionSwitch | null>(null);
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
    onNeedReload() {
      tookOver.current();
    },
  });

  useNewVersionChecks(registration);
  useVersionSwitchEvents(versionSwitch);
  useEffect(() => {
    if (!versionSwitch || !needRefresh) return;
    announceNewVersion();
    versionSwitch.newVersionWaiting();
  }, [versionSwitch, needRefresh]);

  return null;
}

function useNewVersionChecks(registration: ServiceWorkerRegistration | null) {
  useEffect(() => {
    if (!registration) return undefined;
    const check = () => void registration.update().catch(() => {});
    const timer = setInterval(check, NEW_VERSION_CHECK_INTERVAL.total("milliseconds"));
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
