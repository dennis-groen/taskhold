import type { Probe } from "./probe.ts";

const WEB = "apps/web/src";

export const WEB_PROBES: Probe[] = [
  {
    file: `${WEB}/lib/probe.ts`,
    line: `export const now = new Date();`,
    expect:
      "Use Temporal (see ARCHITECTURE.md, Dates and times) instead of Date. Use performance.now() for durations.",
  },
  {
    file: `${WEB}/lib/probe.ts`,
    line: `export const saved = localStorage.getItem("k");`,
    expect:
      "Read and write device storage through @taskhold/core/lib/device-storage.ts, which handles blocked or full storage.",
  },
  {
    file: `${WEB}/lib/browser-storage.ts`,
    line: `export const now = new Date();`,
    expect:
      "Use Temporal (see ARCHITECTURE.md, Dates and times) instead of Date. Use performance.now() for durations.",
  },
  {
    file: `${WEB}/lib/probe.ts`,
    line: `import { toast } from "sonner";`,
    expect:
      "Show toasts through @taskhold/core/lib/feedback.ts, which keeps them one at a time and on the rules in DESIGN.md.",
  },
  {
    file: `${WEB}/components/Probe.tsx`,
    line: `import { todosApi } from "@/features/todos/todos.api.ts";`,
    expect: "Shared code can't depend on features or routes.",
  },
  {
    file: `${WEB}/components/Probe.tsx`,
    line: `import { Check } from "@phosphor-icons/react";`,
    expect:
      "Import icons from @/components/icons.ts, so the icon library can be swapped in one file.",
  },

  {
    file: `${WEB}/features/todos/todos.hooks.ts`,
    line: `import { useMutation } from "@tanstack/react-query";`,
    expect:
      "Declare a change with defineChange (@taskhold/core/lib/offline-changes.ts), so it shows straight away, waits for a connection and survives a restart.",
  },
  {
    file: `${WEB}/features/todos/todos.hooks.ts`,
    line: `import { router } from "@/router.tsx";`,
    expect:
      "Features can't import routes or the router. Read route data with getRouteApi(), and the query client with useQueryClient().",
  },
  {
    file: `${WEB}/features/todos/todos.hooks.ts`,
    line: `import { choresApi } from "@/features/chores/chores.api.ts";`,
    expect: "Features don't import each other. Compose features in a route instead.",
  },
  {
    file: `${WEB}/features/todos/todos.hooks.ts`,
    line: `import { today } from "../../lib/dates.ts";`,
    expect:
      "Relative imports stay inside the feature. Use @/components, @/lib or @taskhold/core/lib for shared code.",
  },

  {
    file: `${WEB}/features/todos/Probe.tsx`,
    line: `import { today } from "@/lib/dates.ts";`,
    expect:
      "Components go in the feature's components/ folder. Only .ts files sit at a feature's root.",
  },
  {
    file: `${WEB}/features/todos/nested/probe.ts`,
    line: `import { today } from "@/lib/dates.ts";`,
    expect:
      "Keep features flat: .ts files at the feature's root, .tsx components directly in components/. Or split the feature.",
  },

  {
    file: `${WEB}/features/reminders/components/Probe.tsx`,
    line: `import { runChange } from "@taskhold/core/lib/offline-changes.ts";`,
    expect:
      "Run changes through the feature's hooks (*.hooks.ts) instead of calling runChange, startChange or useWaitingVars in a component.",
  },
  {
    file: `${WEB}/features/reminders/components/Probe.tsx`,
    line: `import { reminderChanges } from "@taskhold/core/features/reminders/reminders.changes.ts";`,
    expect:
      "Run changes through the feature's hooks (*.hooks.ts) instead of importing *.changes.ts in a component.",
  },
  {
    file: `${WEB}/features/reminders/components/Probe.tsx`,
    line: `import { turnOn } from "@taskhold/core/features/reminders/reminder-commands.ts";`,
    expect:
      "Run changes through the feature's hooks (*.hooks.ts) instead of importing *-commands.ts in a component.",
  },

  {
    file: `${WEB}/features/shopping/components/Probe.tsx`,
    line: `import { addItem } from "@taskhold/core/features/shopping/shopping.api.ts";`,
    expect:
      "Write through the feature's hooks, which run its changes (*.changes.ts), so a write shows straight away, waits for a connection and survives a restart. Read through its queries.",
  },

  {
    file: `${WEB}/features/meals/components/MealDock.tsx`,
    line: `import { getRouteApi } from "@tanstack/react-router";`,
    expect:
      "Docks mount in the household shell before or after their route matches. Use useSearch({ strict: false }) or useParams({ strict: false }) instead of getRouteApi().",
  },

  {
    file: `${WEB}/components/Probe.tsx`,
    line: `import { choreKeys } from "@taskhold/core/features/chores/chores.queries.ts";`,
    expect: "Shared code can't depend on features or routes.",
  },
  {
    file: `${WEB}/features/todos/todos-screen.hooks.ts`,
    line: `import { choreKeys } from "@taskhold/core/features/chores/chores.queries.ts";`,
    expect:
      "Features don't import each other: todos can't use chores's shared code. Compose features in a route instead.",
  },
  {
    file: `${WEB}/features/todos/todos-screen.hooks.ts`,
    line: `export const later = () => import("@taskhold/core/features/chores/chores.queries.ts");`,
    expect:
      "Features don't import each other: todos can't use chores's shared code. Compose features in a route instead.",
  },
  {
    file: `${WEB}/features/todos/todos-screen.hooks.ts`,
    line: `export { choreKeys } from "@taskhold/core/features/chores/chores.queries.ts";`,
    expect:
      "Features don't import each other: todos can't use chores's shared code. Compose features in a route instead.",
  },
  {
    file: `${WEB}/features/todos/todos-screen.hooks.ts`,
    line: `import { todoKeys } from "@taskhold/core/features/todos/todos.queries.ts";`,
    expect: null,
  },
  {
    file: `${WEB}/features/todos/components/OwnProbe.tsx`,
    line: `import { choreKeys } from "@taskhold/core/features/chores/chores.queries.ts";`,
    expect:
      "Features don't import each other: todos can't use chores's shared code. Compose features in a route instead.",
  },
];
