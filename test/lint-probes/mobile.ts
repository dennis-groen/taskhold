import type { Probe } from "./probe.ts";

const MOBILE = "apps/mobile/src";

export const MOBILE_PROBES: Probe[] = [
  {
    file: `${MOBILE}/lib/probe.ts`,
    line: `export const answer = fetch("/api/viewer");`,
    expect:
      "Ask platform() (@taskhold/core/lib/platform.ts) for what the phone does, so it works offline and sends the session.",
  },
  {
    file: `${MOBILE}/lib/probe.ts`,
    line: `export const stream = new EventSource("/api/live");`,
    expect:
      "Ask platform() (@taskhold/core/lib/platform.ts) for what the phone does, so it works offline and sends the session.",
  },
  {
    file: `${MOBILE}/lib/probe.ts`,
    line: `export const madeAt = new Date();`,
    expect:
      "Use Temporal (see ARCHITECTURE.md, Dates and times) instead of Date. Use performance.now() for durations.",
  },
  {
    file: `${MOBILE}/lib/probe.ts`,
    line: `export const listed = new Intl.ListFormat("en");`,
    expect: "Phones may not have Intl.ListFormat. Use andList (lib/and-list.ts).",
  },
  {
    file: `${MOBILE}/lib/probe.ts`,
    line: `import { openDatabaseSync } from "expo-sqlite";`,
    expect:
      "Ask platform() for what the phone does. src/lib/start-phone.ts is where the phone's own modules are wired in, and features/auth/google-account.ts where Google's is.",
  },
  {
    file: `${MOBILE}/lib/probe.ts`,
    line: `import { router } from "@/app/index.tsx";`,
    expect: "Shared phone code can't depend on features, screens or how the app opens.",
  },
  {
    file: `${MOBILE}/lib/probe.ts`,
    line: `import { listsQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";`,
    expect: "Shared phone code can't depend on features, screens or how the app opens.",
  },
  {
    file: `${MOBILE}/components/Probe.tsx`,
    line: `import { useHome } from "@/opening/home.ts";`,
    expect: "Shared phone code can't depend on features, screens or how the app opens.",
  },
  {
    file: `${MOBILE}/components/Probe.tsx`,
    line: `import { getItem } from "expo-secure-store";`,
    expect:
      "Ask platform() for what the phone does. src/lib/start-phone.ts is where the phone's own modules are wired in, and features/auth/google-account.ts where Google's is.",
  },
  {
    file: `${MOBILE}/lib/start-phone.ts`,
    line: `import { getItem } from "expo-secure-store";`,
    expect: null,
  },
  {
    file: `${MOBILE}/lib/start-phone.ts`,
    line: `import { useHome } from "@/opening/home.ts";`,
    expect: "Shared phone code can't depend on features, screens or how the app opens.",
  },
  {
    file: `${MOBILE}/lib/start-phone.ts`,
    line: `export const madeAt = new Date();`,
    expect:
      "Use Temporal (see ARCHITECTURE.md, Dates and times) instead of Date. Use performance.now() for durations.",
  },
  {
    file: `${MOBILE}/features/shopping/probe.ts`,
    line: `import { useMutation } from "@tanstack/react-query";`,
    expect:
      "Declare a change with defineChange (@taskhold/core/lib/offline-changes.ts), so it shows straight away, waits for a connection and survives a restart.",
  },
  {
    file: `${MOBILE}/features/shopping/probe.ts`,
    line: `import { useHome } from "@/opening/home.ts";`,
    expect:
      "Phone features can't import screens or how the app opens. Take what's needed as props.",
  },
  {
    file: `${MOBILE}/features/shopping/probe.ts`,
    line: `import { askGoogleForToken } from "@/features/auth/google-account.ts";`,
    expect: "Features don't import each other. Compose features in a route instead.",
  },
  {
    file: `${MOBILE}/features/shopping/probe.ts`,
    line: `import { router } from "@taskhold/api/src/app.ts";`,
    expect: "Import shared code through its package's exports, and never from the web app.",
  },
  {
    file: `${MOBILE}/features/shopping/probe.ts`,
    line: `import { getNetworkStateAsync } from "expo-network";`,
    expect:
      "Ask platform() for what the phone does. src/lib/start-phone.ts is where the phone's own modules are wired in, and features/auth/google-account.ts where Google's is.",
  },
  {
    file: `${MOBILE}/features/shopping/probe.ts`,
    line: `import { choresQuery } from "@taskhold/core/features/chores/chores.queries.ts";`,
    expect:
      "Features don't import each other: shopping can't use chores's shared code. Compose features in a route instead.",
  },
  {
    file: `${MOBILE}/features/auth/google-account.ts`,
    line: `import { GoogleOneTapSignIn } from "react-native-nitro-google-signin";`,
    expect: null,
  },
  {
    file: `${MOBILE}/features/auth/google-account.ts`,
    line: `import { useHome } from "@/opening/home.ts";`,
    expect:
      "Phone features can't import screens or how the app opens. Take what's needed as props.",
  },
  {
    file: `${MOBILE}/features/shopping/components/Probe.tsx`,
    line: `import { useMutation } from "@tanstack/react-query";`,
    expect:
      "Declare a change with defineChange (@taskhold/core/lib/offline-changes.ts), so it shows straight away, waits for a connection and survives a restart.",
  },
  {
    file: `${MOBILE}/features/shopping/components/Probe.tsx`,
    line: `import { runChange } from "@taskhold/core/lib/offline-changes.ts";`,
    expect:
      "Run changes through the feature's hooks (*.hooks.ts) instead of calling runChange, startChange or useWaitingVars in a component.",
  },
  {
    file: `${MOBILE}/features/shopping/components/Probe.tsx`,
    line: `import { SignInScreen } from "@/features/auth/components/SignInScreen.tsx";`,
    expect: "Features don't import each other. Compose features in a route instead.",
  },
  {
    file: `${MOBILE}/features/shopping/components/Probe.tsx`,
    line: `import ListsRoute from "@/app/index.tsx";`,
    expect:
      "Phone features can't import screens or how the app opens. Take what's needed as props.",
  },
  {
    file: `${MOBILE}/features/shopping/components/Probe.tsx`,
    line: `import { tickItem } from "@taskhold/core/features/shopping/shopping.changes.ts";`,
    expect:
      "Run changes through the feature's hooks (*.hooks.ts) instead of importing *.changes.ts in a component.",
  },
  {
    file: `${MOBILE}/features/shopping/components/Probe.tsx`,
    line: `import { tick } from "@taskhold/core/features/shopping/shopping-commands.ts";`,
    expect:
      "Run changes through the feature's hooks (*.hooks.ts) instead of importing *-commands.ts in a component.",
  },
  {
    file: `${MOBILE}/features/shopping/components/Probe.tsx`,
    line: `import { updateItem } from "@taskhold/core/features/shopping/shopping.api.ts";`,
    expect:
      "Write through the feature's hooks, which run its changes (*.changes.ts), so a write shows straight away, waits for a connection and survives a restart. Read through its queries.",
  },
  {
    file: `${MOBILE}/features/shopping/components/Probe.tsx`,
    line: `import type { ShoppingItem } from "@taskhold/core/features/shopping/shopping.api.ts";`,
    expect: null,
  },
  {
    file: `${MOBILE}/features/shopping/probe.test.tsx`,
    line: `import { openApp } from "../../../test/open-app.tsx";`,
    expect: null,
  },
];
