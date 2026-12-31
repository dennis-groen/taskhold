import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { forgetOfflineCache } from "@taskhold/core/lib/offline-cache.ts";
import { forgetPushDevice } from "@/lib/push-device.ts";

import { authClient } from "./auth-client.ts";

export function useSignOut(): { signingOut: boolean; signOut: () => void } {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);

  async function signOutAndForget() {
    await forgetPushDevice();
    await authClient.signOut();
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
