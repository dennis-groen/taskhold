import { useState } from "react";
import { Text } from "react-native";

import { Button } from "@/components/Button.tsx";
import { GoogleIcon } from "@/components/icons.tsx";
import { NoticeScreen } from "@/components/NoticeScreen.tsx";
import { font, useTheme } from "@/lib/theme.ts";
import { errorMessage } from "@taskhold/core/lib/api.ts";

import {
  GOOGLE_WEB_CLIENT_ID,
  NoGoogleAccountError,
  askGoogleForToken,
} from "../google-account.ts";
import { signInWithGoogleToken } from "../session-requests.ts";

const NO_GOOGLE_ACCOUNT =
  "There's no Google account on this phone. Add one in its settings, then try again.";

export function SignInScreen({
  startDemo,
  onSignedIn,
}: {
  startDemo: (() => Promise<unknown>) | null;
  onSignedIn: () => Promise<void>;
}) {
  const theme = useTheme();
  const [pending, setPending] = useState<"google" | "demo" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function start(how: "google" | "demo", signIn: () => Promise<boolean>, failed: string) {
    setPending(how);
    setProblem(null);
    try {
      if (await signIn()) await onSignedIn();
    } catch (error) {
      setProblem(
        error instanceof NoGoogleAccountError ? NO_GOOGLE_ACCOUNT : errorMessage(error, failed),
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <NoticeScreen
      title="Who's getting the milk?"
      text="Shared shopping, chores and meals for everyone you live with, plus to-dos only you can see."
    >
      {GOOGLE_WEB_CLIENT_ID !== "" && (
        <Button
          label="Continue with Google"
          icon={<GoogleIcon size={18} />}
          pending={pending === "google"}
          disabled={pending !== null}
          onPress={() =>
            void start(
              "google",
              signInWithGoogle,
              "Couldn't sign you in. Check your connection and try again.",
            )
          }
        />
      )}
      {startDemo && (
        <Button
          label="Try the demo"
          variant="outline"
          pending={pending === "demo"}
          disabled={pending !== null}
          onPress={() =>
            void start(
              "demo",
              async () => {
                await startDemo();
                return true;
              },
              "Couldn't start the demo. Check your connection and try again.",
            )
          }
        />
      )}
      {problem && (
        <Text accessibilityRole="alert" style={[font(14), { color: theme.destructive }]}>
          {problem}
        </Text>
      )}
    </NoticeScreen>
  );
}

async function signInWithGoogle(): Promise<boolean> {
  const token = await askGoogleForToken();
  if (token === null) return false;
  await signInWithGoogleToken(token);
  return true;
}
