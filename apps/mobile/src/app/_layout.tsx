import { QueryClientProvider } from "@tanstack/react-query";
import { NavigationBar } from "expo-navigation-bar";
import { Stack } from "expo-router";

import { BottomMessages } from "@/components/BottomMessages.tsx";
import { Button } from "@/components/Button.tsx";
import { NoticeScreen } from "@/components/NoticeScreen.tsx";
import { queryClient } from "@/opening/query-client.ts";
import { LiveUpdates } from "@/opening/LiveUpdates.tsx";
import { Opening } from "@/opening/Opening.tsx";

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <NavigationBar style="auto" />
      <Opening>
        <Stack screenOptions={{ headerShown: false }} />
        <BottomMessages />
        <LiveUpdates />
      </Opening>
    </QueryClientProvider>
  );
}

export function ErrorBoundary({ retry }: { retry: () => Promise<void> }) {
  return (
    <NoticeScreen
      title="Something went wrong"
      text="This page couldn't load. What you've done is saved on this phone."
    >
      <Button label="Try again" onPress={() => void retry()} />
    </NoticeScreen>
  );
}
