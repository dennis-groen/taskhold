import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { notifyAction } from "@/lib/feedback.ts";
import { takeWhatsNew, whatsNewToastText } from "@/lib/whats-new.ts";
import { m } from "@/paraglide/messages.js";

/**
 * After the app moves to a new version that has What's new entries this device hasn't seen, says so
 * once in a toast that leads to the What's new page. Most new versions have none, and say nothing.
 */
export function WhatsNewToast() {
  const navigate = useNavigate();
  useEffect(() => {
    const toast = whatsNewToastText(takeWhatsNew());
    if (!toast) return;
    notifyAction(
      toast.message,
      { label: m.whats_new_see(), onClick: () => void navigate({ to: "/household/whats-new" }) },
      toast.detail,
    );
  }, [navigate]);
  return null;
}
