import type { Probe } from "./probe.ts";

const CORE = "packages/core/src";

export const CORE_PROBES: Probe[] = [
  {
    file: `${CORE}/lib/probe.ts`,
    line: `export const listed = new Intl.ListFormat("en");`,
    expect: "Phones may not have Intl.ListFormat. Use andList (lib/and-list.ts).",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `export const id = crypto.randomUUID();`,
    expect:
      "Shared code runs in the browser and in React Native. Ask platform() (lib/platform.ts) for what the device does, and let each app supply it.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `export const online = navigator.onLine;`,
    expect:
      "Shared code runs in the browser and in React Native. Ask platform() (lib/platform.ts) for what the device does, and let each app supply it.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `export const answer = fetch("/api/viewer");`,
    expect:
      "Shared code runs in the browser and in React Native. Ask platform() (lib/platform.ts) for what the device does, and let each app supply it.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `export const saved = localStorage.getItem("k");`,
    expect:
      "Shared code runs in the browser and in React Native. Ask platform() (lib/platform.ts) for what the device does, and let each app supply it.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `export const mode = process.env.MODE;`,
    expect:
      "Shared code runs in the browser and in React Native. Ask platform() (lib/platform.ts) for what the device does, and let each app supply it.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `export const hidden = document.hidden;`,
    expect:
      "Shared code has no page. Follow focusManager from @tanstack/react-query for whether the app is in view, or leave it to the app.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `export const width = window.innerWidth;`,
    expect:
      "Shared code has no page. Follow focusManager from @tanstack/react-query for whether the app is in view, or leave it to the app.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `export const page = globalThis.document;`,
    expect:
      "Shared code has no page. Follow focusManager from @tanstack/react-query for whether the app is in view, or leave it to the app.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `export const madeAt = new Date();`,
    expect:
      "Use Temporal (see ARCHITECTURE.md, Dates and times) instead of Date. Use performance.now() for durations.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `import { toast } from "sonner";`,
    expect:
      "Shared code draws nothing and knows no routes. Leave components, toasts, routing and Node to the apps.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `import { createPortal } from "react-dom";`,
    expect:
      "Shared code draws nothing and knows no routes. Leave components, toasts, routing and Node to the apps.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `import { View } from "react-native";`,
    expect:
      "Shared code draws nothing and knows no routes. Leave components, toasts, routing and Node to the apps.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `import { readFileSync } from "node:fs";`,
    expect:
      "Shared code draws nothing and knows no routes. Leave components, toasts, routing and Node to the apps.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `import { useNavigate } from "@tanstack/react-router";`,
    expect:
      "Shared code draws nothing and knows no routes. Leave components, toasts, routing and Node to the apps.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `import { haptics } from "@/lib/haptics.ts";`,
    expect:
      "Shared code can't import an app, or itself by its package name. Use a relative import.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `import { today as ownToday } from "@taskhold/core/lib/dates.ts";`,
    expect:
      "Shared code can't import an app, or itself by its package name. Use a relative import.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `import { todoKeys } from "../features/todos/todos.queries.ts";`,
    expect: "Shared code can't depend on a feature.",
  },
  {
    file: `${CORE}/lib/probe.ts`,
    line: `import { today } from "./dates.ts";`,
    expect: null,
  },
  {
    file: `${CORE}/features/todos/todo-probe.ts`,
    line: `import { choreKeys } from "../chores/chores.queries.ts";`,
    expect: "Shared features don't import each other. Compose them in an app's route.",
  },
  {
    file: `${CORE}/features/todos/todo-probe.ts`,
    line: `import { choreKeys as keys } from "../../features/chores/chores.queries.ts";`,
    expect: "Shared features don't import each other. Compose them in an app's route.",
  },
  {
    file: `${CORE}/features/todos/todo-probe.ts`,
    line: `import { useMutation } from "@tanstack/react-query";`,
    expect:
      "Declare a change with defineChange (@taskhold/core/lib/offline-changes.ts), so it shows straight away, waits for a connection and survives a restart.",
  },
  {
    file: `${CORE}/features/todos/todo-probe.ts`,
    line: `import { toast } from "sonner";`,
    expect:
      "Shared code draws nothing and knows no routes. Leave components, toasts, routing and Node to the apps.",
  },
  {
    file: `${CORE}/features/todos/todo-probe.ts`,
    line: `import { haptics } from "@/lib/haptics.ts";`,
    expect:
      "Shared code can't import an app, or itself by its package name. Use a relative import.",
  },
  {
    file: `${CORE}/features/todos/todo-probe.ts`,
    line: `export const id = crypto.randomUUID();`,
    expect:
      "Shared code runs in the browser and in React Native. Ask platform() (lib/platform.ts) for what the device does, and let each app supply it.",
  },
  {
    file: `${CORE}/features/todos/todo-probe.ts`,
    line: `import { today } from "../../lib/dates.ts";`,
    expect: null,
  },
  {
    file: `${CORE}/features/todos/todo-probe.ts`,
    line: `import { todoKeys } from "./todos.queries.ts";`,
    expect: null,
  },
  {
    file: `${CORE}/features/todos/nested/probe.ts`,
    line: `import { today } from "../../../lib/dates.ts";`,
    expect: "Keep shared features flat: .ts files at the feature's root. Or split the feature.",
  },
  {
    file: `${CORE}/features/todos/todo-probe.test.ts`,
    line: `export const id = crypto.randomUUID();`,
    expect: null,
  },
  {
    file: `${CORE}/lib/use-too-many-probe.ts`,
    line: `import { useEffect } from "react"; export function useTooManyProbe() { useEffect(() => { let stopped = false; let tries = 0; const retry = () => { tries++; }; retry(); return () => { stopped = true; }; }, []); }`,
    expect:
      "File has 2 variables that functions inside their scope change (tries, stopped; limit 1).",
  },
];
