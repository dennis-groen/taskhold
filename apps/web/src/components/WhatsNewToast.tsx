import { onlineManager } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";

import { notify, notifyAction } from "@taskhold/core/lib/feedback.ts";
import { takeWhatsNew, whatsNewToastText } from "@/lib/whats-new-seen.ts";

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
      () => undefined,
    );
    return () => {
      left = true;
    };
  }, [navigate]);
  return null;
}
