import { onlineManager } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { notify, notifyAction } from "@/lib/feedback.ts";
import { takeWhatsNew, whatsNewToastText } from "@/lib/whats-new-seen.ts";

/**
 * After the app moves to a new version that has What's new entries this device hasn't seen, says so
 * once in a toast that leads to the What's new page. Most new versions have none, and say nothing.
 * Offline it only says so (whatsNewToastText), or waits for the next start if the notes aren't here.
 */
export function WhatsNewToast() {
  const navigate = useNavigate();
  useEffect(() => {
    let left = false;
    void import("@/lib/whats-new.ts").then(
      ({ WHATS_NEW }) => {
        if (left) return;
        const toast = whatsNewToastText(takeWhatsNew(WHATS_NEW), onlineManager.isOnline());
        if (!toast) return;
        if (!toast.opensPage) {
          notify(toast.message, toast.detail);
          return;
        }
        notifyAction(
          toast.message,
          { label: "See what's new", onClick: () => void navigate({ to: "/household/whats-new" }) },
          toast.detail,
        );
      },
      // No connection, and not fetched before: the next start says it
      () => undefined,
    );
    return () => {
      left = true;
    };
  }, [navigate]);
  return null;
}
