import { onlineManager } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { notify, notifyAction } from "@/lib/feedback.ts";
import { takeWhatsNew, whatsNewToastText } from "@/lib/whats-new.ts";

/**
 * After the app moves to a new version that has What's new entries this device hasn't seen, says so
 * once in a toast that leads to the What's new page. Most new versions have none, and say nothing.
 * Offline it only says so: the page is kept once fetched, not as the app installs (offline-files.ts).
 */
export function WhatsNewToast() {
  const navigate = useNavigate();
  useEffect(() => {
    const toast = whatsNewToastText(takeWhatsNew());
    if (!toast) return;
    if (!onlineManager.isOnline()) {
      notify(toast.message, toast.detail);
      return;
    }
    notifyAction(
      toast.message,
      { label: "See what's new", onClick: () => void navigate({ to: "/household/whats-new" }) },
      toast.detail,
    );
  }, [navigate]);
  return null;
}
