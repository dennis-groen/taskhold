import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

import { offerUpdate } from "@/lib/feedback.ts";

// An app left open for days still hears about new versions. Phones pause this timer while the app
// is in the background, so it also checks each time the app comes back to the front.
const UPDATE_CHECK_INTERVAL = Temporal.Duration.from({ hours: 1 });

/**
 * Registers the service worker, and when a new version has been downloaded offers to switch to
 * it in a toast. Switching reloads the page, so it waits for the person rather than interrupting them.
 */
export function UpdatePrompt() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registered) {
      if (registered) setRegistration(registered);
    },
  });
  useUpdateChecks(registration);

  useEffect(() => {
    if (!needRefresh) return;
    // Stays until the person picks: reloading interrupts whatever they're doing
    offerUpdate(
      () => reload(updateServiceWorker),
      () => setNeedRefresh(false),
    );
  }, [needRefresh, setNeedRefresh, updateServiceWorker]);

  return null;
}

/** Asks the server for a new version every hour and whenever the app comes back to the front */
function useUpdateChecks(registration: ServiceWorkerRegistration | null) {
  useEffect(() => {
    if (!registration) return undefined;
    // Offline or the server is down: the next check will do
    const check = () => void registration.update().catch(() => {});
    const timer = setInterval(check, UPDATE_CHECK_INTERVAL.total("milliseconds"));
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

function reload(updateServiceWorker: (reloadPage?: boolean) => Promise<void>) {
  // The plugin reloads by itself only if this tab was opened with a service worker already in
  // charge; on someone's first visit it wasn't, so reload once the new version takes over
  navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
    once: true,
  });
  void updateServiceWorker(true);
}
