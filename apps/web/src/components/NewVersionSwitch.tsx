import { useEffect, useRef, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

import { provideNewVersionCheck, switchesOnReturn } from "@/lib/new-version.ts";

// An app left open for days still hears about new versions. Phones pause this timer while the app
// is in the background, so it also checks each time the app comes back to the front.
const NEW_VERSION_CHECK_INTERVAL = Temporal.Duration.from({ hours: 1 });

type UpdateServiceWorker = (reloadPage?: boolean) => Promise<void>;

/**
 * Registers the service worker and moves to a new version without asking, when nobody sees it
 * happen: as the app comes back to the front after a while away (`lib/new-version.ts`). Also lets
 * the What's new page check by hand, which switches at once.
 */
export function NewVersionSwitch() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  // Someone checked by hand and a new version was found: switch as soon as it's ready
  const [switchWhenReady, setSwitchWhenReady] = useState(false);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registered) {
      if (registered) setRegistration(registered);
    },
    // The new version took over. Left to itself the plugin reloads here, also when another tab
    // switched, in front of someone reading this one: that tab waits for its own moment instead
    onNeedReload() {
      if (switching) window.location.reload();
      else takenOverElsewhere = true;
    },
  });

  useNewVersionChecks(registration);
  useSwitchOnReturn(needRefresh, updateServiceWorker);
  useCheckByHand(registration, setSwitchWhenReady);

  useEffect(() => {
    if (switchWhenReady && needRefresh) switchNow(updateServiceWorker);
  }, [switchWhenReady, needRefresh, updateServiceWorker]);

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

/**
 * Switches when the app comes back after a while away and nothing is in use, or when the new
 * version turns up a moment later, as long as nothing has been touched since coming back
 */
function useSwitchOnReturn(needRefresh: boolean, updateServiceWorker: UpdateServiceWorker) {
  const hiddenSince = useRef<Temporal.Instant | null>(null);
  // The last return to the front: when, how long it was away, and whether it's been touched since
  const lastReturn = useRef<{
    at: Temporal.Instant;
    hiddenFor: Temporal.Duration;
    touched: boolean;
  } | null>(null);

  useEffect(() => {
    const trySwitch = () => {
      const back = lastReturn.current;
      if (!needRefresh || !back) return;
      const switches = switchesOnReturn({
        hiddenFor: back.hiddenFor,
        sinceReturn: back.at.until(Temporal.Now.instant()),
        busy: back.touched || somethingInUse(),
      });
      if (switches) switchNow(updateServiceWorker);
    };
    const onVisibility = () => {
      const now = Temporal.Now.instant();
      if (document.visibilityState === "hidden") {
        hiddenSince.current = now;
        lastReturn.current = null;
        return;
      }
      if (!hiddenSince.current) return;
      lastReturn.current = { at: now, hiddenFor: hiddenSince.current.until(now), touched: false };
      hiddenSince.current = null;
      trySwitch();
    };
    const onTouch = () => {
      if (lastReturn.current) lastReturn.current.touched = true;
    };
    trySwitch();
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("pointerdown", onTouch, true);
    document.addEventListener("keydown", onTouch, true);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("pointerdown", onTouch, true);
      document.removeEventListener("keydown", onTouch, true);
    };
  }, [needRefresh, updateServiceWorker]);
}

/**
 * Lets the What's new page ask for a new version now. Answers once the new version has downloaded
 * (or failed to), so the page never says it's switching to one that won't come.
 */
function useCheckByHand(
  registration: ServiceWorkerRegistration | null,
  setSwitchWhenReady: (ready: boolean) => void,
) {
  useEffect(() => {
    if (!registration) return undefined;
    return provideNewVersionCheck(async () => {
      try {
        await registration.update();
      } catch {
        return "failed";
      }
      const installing = registration.installing;
      if (installing && !(await installs(installing))) return "failed";
      if (!registration.waiting) return "latest";
      setSwitchWhenReady(true);
      return "switching";
    });
  }, [registration, setSwitchWhenReady]);
}

/** Waits for a downloading service worker to finish: true once it's ready to take over */
function installs(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const settle = () => {
      if (worker.state === "installing") return;
      worker.removeEventListener("statechange", settle);
      resolve(worker.state !== "redundant");
    };
    worker.addEventListener("statechange", settle);
    settle();
  });
}

/** A sheet or dialog is open, or someone is typing: a reload would lose what they're doing */
function somethingInUse(): boolean {
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return true;
  const active = document.activeElement;
  return (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement ||
    (active instanceof HTMLElement && active.isContentEditable)
  );
}

/** This tab asked to switch, and reloads once the new version takes over */
let switching = false;
/** Another tab switched: the new version already runs this tab's service worker */
let takenOverElsewhere = false;

/** Reloads into the waiting new version, once however many reasons ask for it */
function switchNow(updateServiceWorker: UpdateServiceWorker) {
  if (switching) return;
  switching = true;
  if (takenOverElsewhere) {
    window.location.reload();
    return;
  }
  // The plugin reloads by itself only if this tab was opened with a service worker already in
  // charge; on someone's first visit it wasn't, so reload once the new version takes over
  navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
    once: true,
  });
  void updateServiceWorker(true);
}
