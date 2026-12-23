import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { forgetOfflineCache } from "@/lib/offline-cache.ts";
import { forgetPushDevice } from "@/lib/push-device.ts";

import { authClient } from "./auth-client.ts";

/** Signs out here, and forgets this person's data on the device */
export function useSignOut(): { signingOut: boolean; signOut: () => void } {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // One tap is enough; a second while it runs would sign out twice
  const [signingOut, setSigningOut] = useState(false);

  async function signOutAndForget() {
    // The next person to sign in here shouldn't get this person's reminders
    await forgetPushDevice();
    await authClient.signOut();
    // Nor their lists and to-dos, in memory or kept on the device
    forgetOfflineCache(queryClient);
    await navigate({ to: "/" });
  }

  return {
    signingOut,
    signOut: () => {
      setSigningOut(true);
      void signOutAndForget().finally(() => setSigningOut(false));
    },
  };
}
