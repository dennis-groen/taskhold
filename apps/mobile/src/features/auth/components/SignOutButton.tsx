import { useQueryClient } from "@tanstack/react-query";
import { changesLabel } from "@taskhold/core/lib/connection-row.ts";
import { changeFailed } from "@taskhold/core/lib/feedback.ts";
import { forgetOfflineCache } from "@taskhold/core/lib/offline-cache.ts";
import { useWaitingChanges } from "@taskhold/core/lib/offline-changes.ts";
import { useState } from "react";
import { Alert } from "react-native";

import { Button } from "@/components/Button.tsx";

import { forgetGoogleAccount } from "../google-account.ts";
import { signOut } from "../session-requests.ts";

const WORDS = {
  account: {
    label: "Sign out",
    title: "Sign out?",
    text: "Your lists are removed from this phone. They stay in your household.",
    failed: "Couldn't sign out. Check your connection and try again.",
  },
  demo: {
    label: "End the demo",
    title: "End the demo?",
    text: "The demo household and its lists are deleted now. You can start a fresh one from the sign-in page.",
    failed: "Couldn't end the demo. Check your connection and try again.",
  },
};

export function SignOutButton({
  endDemo,
  onSignedOut,
}: {
  endDemo: (() => Promise<unknown>) | null;
  onSignedOut: () => Promise<void>;
}) {
  const queryClient = useQueryClient();
  const waiting = useWaitingChanges().length;
  const [pending, setPending] = useState(false);
  const { label, title, text, failed } = WORDS[endDemo ? "demo" : "account"];

  async function leave() {
    setPending(true);
    try {
      if (endDemo) await endDemo();
      else await signOut();
      await forgetGoogleAccount();
      forgetOfflineCache(queryClient);
      await onSignedOut();
    } catch (error) {
      changeFailed(error, failed);
    } finally {
      setPending(false);
    }
  }

  const lost = `${changesLabel(waiting)} ${waiting === 1 ? "hasn't" : "haven't"} been sent yet and will be lost.`;
  const ask = () =>
    Alert.alert(title, waiting > 0 ? `${lost} ${text}` : text, [
      { text: "Cancel", style: "cancel" },
      { text: label, style: "destructive", onPress: () => void leave() },
    ]);

  return <Button label={label} variant="outline" pending={pending} onPress={ask} />;
}
