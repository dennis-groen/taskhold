import { startDemo } from "@taskhold/core/features/demo/demo.api.ts";
import type { ReactNode } from "react";
import { Linking } from "react-native";

import { Button } from "@/components/Button.tsx";
import { NoticeScreen } from "@/components/NoticeScreen.tsx";
import { SignInScreen } from "@/features/auth/components/SignInScreen.tsx";
import { API_URL } from "@/lib/api-url.ts";

import { Connecting } from "./Connecting.tsx";
import { HomeContext } from "./home.ts";
import { useOpening } from "./opening.hooks.ts";

export function Opening({ children }: { children: ReactNode }) {
  const { opened, reopen } = useOpening();
  switch (opened?.kind) {
    case undefined:
      return <Connecting />;
    case "unreachable":
      return (
        <NoticeScreen
          title="Can't reach taskhold"
          text="Your lists will load as soon as you're connected again."
        >
          <Button label="Try again" onPress={() => void reopen()} />
        </NoticeScreen>
      );
    case "no-household":
      return (
        <NoticeScreen
          title="You're not in a household yet"
          text="Open taskhold in your browser to start a household or join one with an invite code, then come back here."
        >
          <Button label="I've joined one" onPress={() => void reopen({ wait: true })} />
          <Button
            label="Open the website"
            variant="outline"
            onPress={() => void Linking.openURL(API_URL)}
          />
        </NoticeScreen>
      );
    case "signed-out":
      return (
        <SignInScreen
          startDemo={opened.demo ? startDemo : null}
          onSignedIn={() => reopen({ wait: true })}
        />
      );
    case "home":
      return <HomeContext value={{ ...opened, reopen }}>{children}</HomeContext>;
  }
}
