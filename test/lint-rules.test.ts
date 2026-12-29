// Runs oxlint with the repo's .oxlintrc.json over probe files that each break one rule, in a temp
// copy of the folder layout, so a rule that stops firing (a pattern dropped from an override, a
// regex oxlint can't parse, a glob that no longer matches) fails here instead of going quiet.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");

/** One import (or statement) at a path, and the rule message it should trip, or null if allowed */
type Probe = { file: string; line: string; expect: string | null };

const API = "apps/api/src";
const WEB = "apps/web/src";

const PROBES: Probe[] = [
  // API domain modules (any feature file without a role)
  {
    file: `${API}/features/todos/todo-probe.ts`,
    line: `import { eq } from "drizzle-orm";`,
    expect: "Domain modules stay free of the database. Build queries in the feature's repo.",
  },
  {
    file: `${API}/features/todos/todo-probe.ts`,
    line: `import { todosRepo } from "./todos.repo.ts";`,
    expect: "Domain modules stay free of the database. Call repo functions from a service.",
  },
  {
    file: `${API}/features/todos/todo-probe.ts`,
    line: `import { todos } from "./todos.table.ts";`,
    expect: "Domain modules stay free of tables at runtime. Use schemas or type imports.",
  },
  {
    file: `${API}/features/todos/todo-probe.ts`,
    line: `import type { Todo } from "./todos.table.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/todos/todo-probe.ts`,
    line: `import { todoRoutes } from "./todos.routes.ts";`,
    expect: "Domain modules can't depend on the HTTP layer.",
  },

  // API routes
  {
    file: `${API}/features/todos/todos.routes.ts`,
    line: `import { todosRepo } from "./todos.repo.ts";`,
    expect: "The HTTP layer calls services. Only repo files touch the database.",
  },
  {
    file: `${API}/features/todos/todos.routes.ts`,
    line: `import { choreRoutes } from "../chores/chores.routes.ts";`,
    expect: "Routers meet in app.ts. Call the other feature's service.",
  },

  // API services
  {
    file: `${API}/features/todos/todos.service.ts`,
    line: `import { eq } from "drizzle-orm";`,
    expect: "Services hold business rules. Build queries in the feature's repo.",
  },
  {
    file: `${API}/features/todos/todos.service.ts`,
    line: `import { db } from "../../db/db.ts";`,
    expect: "Services query through the repo. Use transaction() to group repo calls.",
  },
  {
    file: `${API}/features/todos/todos.service.ts`,
    line: `import { todoRoutes } from "./todos.routes.ts";`,
    expect: "Services can't depend on the HTTP layer.",
  },
  {
    file: `${API}/features/todos/todos.service.ts`,
    line: `import { choresRepo } from "../chores/chores.repo.ts";`,
    expect: "Call the other feature's service, never its repo or routes.",
  },
  {
    file: `${API}/features/chores/chores.service.ts`,
    line: `import { transaction } from "../../db/db.ts";`,
    expect: "Write through householdWrites, which opens the transaction for you.",
  },
  {
    file: `${API}/features/chores/chores.service.ts`,
    line: `import { announce } from "../live/live-changes.ts";`,
    expect: "Call scope.changed() inside householdWrites; it announces on commit.",
  },
  {
    file: `${API}/features/chores/shown-chores.ts`,
    line: `import { eq } from "drizzle-orm";`,
    expect: "Build queries in the chores repo.",
  },
  {
    file: `${API}/features/chores/shown-chores.ts`,
    line: `import { db } from "../../db/db.ts";`,
    expect: "Reads run on the executor the caller passes.",
  },
  {
    file: `${API}/features/chores/shown-chores.ts`,
    line: `import { announce } from "../live/live-changes.ts";`,
    expect: "Reading chores changes nothing to announce.",
  },
  {
    file: `${API}/features/shopping/bought-items.ts`,
    line: `import { eq } from "drizzle-orm";`,
    expect: "Build queries in the shopping repo.",
  },
  {
    file: `${API}/features/shopping/bought-items.ts`,
    line: `import { shoppingPurchase } from "./shopping.table.ts";`,
    expect: "Build queries in the shopping repo.",
  },
  {
    file: `${API}/features/shopping/bought-items.ts`,
    line: `import { db } from "../../db/db.ts";`,
    expect: "Run on the executor or transaction the caller passes.",
  },
  {
    file: `${API}/features/shopping/bought-items.ts`,
    line: `import { announce } from "../live/live-changes.ts";`,
    expect: "The shopping service's scope.changed() announces what this writes.",
  },
  {
    file: `${API}/features/shopping/shopping.service.ts`,
    line: `import { findRunningTrip } from "./shopping-trips.repo.ts";`,
    expect: "Go through shopping-trips.ts, the only caller of the trips repo.",
  },
  {
    file: `${API}/features/shopping/shopping-trips.ts`,
    line: `import { findRunningTrip } from "./shopping-trips.repo.ts";`,
    expect: null,
  },

  // API repos, tables and schemas, feature infrastructure, shared code
  {
    file: `${API}/features/todos/todos.repo.ts`,
    line: `import { todosService } from "./todos.service.ts";`,
    expect: "The repo is the bottom layer. It can't call services or routes.",
  },
  {
    file: `${API}/features/demo/demo.repo.ts`,
    line: `import { todosRepo } from "../todos/todos.repo.ts";`,
    expect:
      "A repo queries its own feature's tables. Import the other feature's table, not its repo.",
  },
  {
    file: `${API}/features/todos/todos.schema.ts`,
    line: `import { todosRepo } from "./todos.repo.ts";`,
    expect:
      "Tables and schemas define shapes only; they can't import db, repos, services or routes.",
  },
  {
    file: `${API}/features/live/live-changes.ts`,
    line: `import { liveService } from "./live.service.ts";`,
    expect: "Feature infrastructure can't import routes, services or repos.",
  },
  {
    file: `${API}/lib/probe.ts`,
    line: `import { todosService } from "../features/todos/todos.service.ts";`,
    expect: "Shared code can't depend on a feature.",
  },
  {
    file: `${API}/lib/probe.ts`,
    line: `export const envVal = process.env.FOO;`,
    expect: "Read environment variables from apps/api/src/env.ts, which validates them at startup.",
  },
  {
    file: `${API}/lib/probe.ts`,
    line: `console.log("debug");`,
    expect: "Unexpected console statement",
  },

  // API files the web app bundles
  {
    file: `${API}/features/chores/chore-schedule.ts`,
    line: `import { z } from "zod";`,
    expect:
      "The web app bundles this file (see exports in apps/api/package.json). Import types only, so no server code reaches the browser.",
  },
  {
    file: `${API}/features/chores/chore-schedule.ts`,
    line: `import type { Chore } from "./chores.schema.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/chores/chore-moves.ts`,
    line: `import { markDone } from "../chores/chore-schedule.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/chores/chore-moves.ts`,
    line: `import { readChore } from "./shown-chores.ts";`,
    expect:
      "The web app bundles this file (see exports in apps/api/package.json). Import types, or the schedule rules in ../chores/chore-schedule.ts, so no server code reaches the browser.",
  },
  {
    file: `${API}/features/chores/chore-moves.ts`,
    line: `import type { ShownChore } from "./shown-chores.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/todos/todo-moves.ts`,
    line: `import { markDone } from "../chores/chore-schedule.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/todos/todo-moves.ts`,
    line: `import { repeatOf } from "../chores/repeat-columns.ts";`,
    expect:
      "The web app bundles this file (see exports in apps/api/package.json). Import types, or the schedule rules in ../chores/chore-schedule.ts, so no server code reaches the browser.",
  },
  {
    file: `${API}/features/todos/todo-moves.ts`,
    line: `import type { Todo } from "./todos.schema.ts";`,
    expect: null,
  },

  // Web shared code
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
      "Read and write device storage through @/lib/device-storage.ts, which handles blocked or full storage.",
  },
  {
    file: `${WEB}/lib/probe.ts`,
    line: `// oxlint-disable-next-line no-console`,
    expect: "is not in lint/allowed-directives.json for this file.",
  },
  {
    file: `${WEB}/lib/device-storage.ts`,
    line: `export const now = new Date();`,
    expect:
      "Use Temporal (see ARCHITECTURE.md, Dates and times) instead of Date. Use performance.now() for durations.",
  },
  {
    file: `${WEB}/lib/probe.ts`,
    line: `import { toast } from "sonner";`,
    expect:
      "Show toasts through @/lib/feedback.ts, which keeps them one at a time and on the rules in DESIGN.md.",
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

  // Web feature root files
  {
    file: `${WEB}/features/todos/todos.hooks.ts`,
    line: `import { useMutation } from "@tanstack/react-query";`,
    expect:
      "Declare a change with defineChange (lib/offline-changes.ts), so it shows straight away, waits for a connection and survives a restart.",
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
    expect: "Relative imports stay inside the feature. Use @/components or @/lib for shared code.",
  },

  // Web feature layout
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

  // Web components of a feature whose writes aren't changes
  {
    file: `${WEB}/features/reminders/components/Probe.tsx`,
    line: `import { runChange } from "@/lib/offline-changes.ts";`,
    expect:
      "Run changes through the feature's hooks (*.hooks.ts) instead of calling runChange, startChange or useWaitingVars in a component.",
  },
  {
    file: `${WEB}/features/reminders/components/Probe.tsx`,
    line: `import { reminderChanges } from "../reminders.changes.ts";`,
    expect:
      "Run changes through the feature's hooks (*.hooks.ts) instead of importing *.changes.ts in a component.",
  },
  {
    file: `${WEB}/features/reminders/components/Probe.tsx`,
    line: `import { turnOn } from "../reminder-commands.ts";`,
    expect:
      "Run changes through the feature's hooks (*.hooks.ts) instead of importing *-commands.ts in a component.",
  },

  // Web components of an area whose writes are changes
  {
    file: `${WEB}/features/shopping/components/Probe.tsx`,
    line: `import { addItem } from "../shopping.api.ts";`,
    expect:
      "Write through the feature's hooks, which run its changes (*.changes.ts), so a write shows straight away, waits for a connection and survives a restart. Read through its queries.",
  },

  // Dock components rendered in the household shell
  {
    file: `${WEB}/features/meals/components/MealDock.tsx`,
    line: `import { getRouteApi } from "@tanstack/react-router";`,
    expect:
      "Docks mount in the household shell before or after their route matches. Use useSearch({ strict: false }) or useParams({ strict: false }) instead of getRouteApi().",
  },

  // Fixed waits in tests (local/no-fixed-wait)
  ...[
    `await new Promise((resolve) => setTimeout(resolve, 100));`,
    `const settle = (ms: number) => new Promise((resolve) => globalThis.setTimeout(resolve, ms));`,
    `import { setTimeout as sleep } from "node:timers/promises";`,
    `await page.waitForTimeout(300);`,
  ].map((line) => ({
    file: `${API}/features/todos/wait-probe.test.ts`,
    line,
    expect: "Don't wait a set time in a test: it fails at random on a busy machine.",
  })),
  {
    // Lets queued work run, however long that takes
    file: `${API}/features/todos/wait-probe.test.ts`,
    line: `await new Promise((resolve) => setTimeout(resolve, 0));`,
    expect: null,
  },
  {
    file: `${API}/lib/wait-probe.ts`,
    line: `export const later = () => new Promise((resolve) => setTimeout(resolve, 100));`,
    expect: null,
  },
  {
    file: "apps/api/test/wait-probe.ts",
    line: `export const later = () => new Promise((resolve) => setTimeout(resolve, 100));`,
    expect: "Don't wait a set time in a test: it fails at random on a busy machine.",
  },

  // Frontend state ceiling (local/frontend-state)
  {
    file: `${WEB}/components/TooManyStatesProbe.tsx`,
    line: `import { useState } from "react"; export function TooManyStatesProbe() { const [a] = useState(1); const [b] = useState(2); const [c] = useState(3); const [d] = useState(4);`,
    expect: null,
  },
  {
    file: `${WEB}/components/TooManyStatesProbe.tsx`,
    line: `const [e] = useState(5); return [a, b, c, d, e]; }`,
    expect: "File has 5 useState calls (limit 4).",
  },
  {
    file: `${WEB}/components/StatefulEffectsProbe.tsx`,
    line: `import { useEffect, useState } from "react"; export function StatefulEffectsProbe() { const [a, setA] = useState(0); const [b, setB] = useState(0); useEffect(() => { setA(1); }, []);`,
    expect: null,
  },
  {
    file: `${WEB}/components/StatefulEffectsProbe.tsx`,
    line: `useEffect(() => { setB(2); }, []); return [a, b]; }`,
    expect: "File has 2 useEffect hooks calling local useState setters (limit 1).",
  },
  // Carried variables: state a hook keeps in `let`s its callbacks change
  {
    file: `${WEB}/lib/use-carried-probe.ts`,
    line: `import { useEffect } from "react"; export function useCarriedProbe() { useEffect(() => { let stopped = false; let tries = 0;`,
    expect: null,
  },
  {
    file: `${WEB}/lib/use-carried-probe.ts`,
    line: `const retry = () => { tries++; }; addEventListener("online", retry); return () => { stopped = true; }; }, []); }`,
    expect:
      "File has 2 variables that functions inside their scope change (tries, stopped; limit 1).",
  },
  {
    // One cancelled flag is the usual guard for an async effect
    file: `${WEB}/lib/use-cancel-probe.ts`,
    line: `import { useEffect } from "react"; export function useCancelProbe() { useEffect(() => { let cancelled = false; void fetch("/").then(() => cancelled); return () => { cancelled = true; }; }, []); }`,
    expect: null,
  },
  {
    file: `${WEB}/components/ModuleStateProbe.tsx`,
    line: `let lastShown = null; export function ModuleStateProbe() { return <button onClick={() => { lastShown = 1; }} />; }`,
    expect: "File has 1 module-level variables that its functions change (lastShown; limit 0)",
  },
  {
    // A plain module is where such decisions belong, tested
    file: `${WEB}/lib/carried-probe.ts`,
    line: `let timer = 0; let count = 0; export function start() { timer = 1; count++; return () => { timer = 0; }; }`,
    expect: null,
  },
  {
    // A loop's counter and a name a parameter hides aren't carried
    file: `${WEB}/lib/use-loop-probe.ts`,
    line: `export function useLoopProbe(items: number[]) { let total = 0; for (let i = 0; i < items.length; i++) total += i; let seen = 0; return items.map((seen) => { seen = seen + total; return seen; }); }`,
    expect: null,
  },
  {
    file: `${WEB}/components/CleanEffectsProbe.tsx`,
    line: `import { useEffect, useState } from "react"; export function CleanEffectsProbe() { const [a] = useState(0); useEffect(() => { document.title = String(a); }, [a]); useEffect(() => () => {}, []); return a; }`,
    expect: null,
  },
];

type Diagnostic = {
  message: string;
  code: string;
  help?: string;
  filename: string;
  labels?: { span: { line: number } }[];
};

/** Strips `//` line comments from JSONC while keeping string literals intact */
function parseJsonc(source: string): unknown {
  const withoutComments = source.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*/g, (match) =>
    match.startsWith("//") ? "" : match,
  );
  return JSON.parse(withoutComments);
}

function collectMessages(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(collectMessages);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, nested]) =>
    key === "message" && typeof nested === "string" ? [nested] : collectMessages(nested),
  );
}

const configSource = readFileSync(path.join(ROOT, ".oxlintrc.json"), "utf8");
let tree = "";
let diagnostics: Diagnostic[] = [];

beforeAll(() => {
  tree = mkdtempSync(path.join(tmpdir(), "taskhold-lint-rules-"));
  cpSync(path.join(ROOT, "lint"), path.join(tree, "lint"), { recursive: true });
  // Type-aware rules need the real tsconfigs and aren't what this test is about
  writeFileSync(
    path.join(tree, ".oxlintrc.json"),
    configSource.replace(/"typeAware":\s*true/, '"typeAware": false'),
  );

  const byFile = Map.groupBy(PROBES, (probe) => probe.file);
  for (const [file, probes] of byFile) {
    mkdirSync(path.dirname(path.join(tree, file)), { recursive: true });
    writeFileSync(path.join(tree, file), `${probes.map((probe) => probe.line).join("\n")}\n`);
  }

  const run = spawnSync(
    path.join(ROOT, "node_modules/.bin/oxlint"),
    ["-c", ".oxlintrc.json", "--format", "json", "."],
    { cwd: tree, encoding: "utf8" },
  );
  if (!run.stdout.startsWith("{")) {
    throw new Error(`oxlint didn't lint the probes:\n${run.stdout}${run.stderr}`);
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- oxlint's JSON output
  diagnostics = (JSON.parse(run.stdout) as { diagnostics: Diagnostic[] }).diagnostics;
});

afterAll(() => {
  if (tree) rmSync(tree, { recursive: true, force: true });
});

function diagnosticsAt(probe: Probe): Diagnostic[] {
  const lineNumber =
    PROBES.filter((other) => other.file === probe.file).findIndex((other) => other === probe) + 1;
  return diagnostics.filter(
    (diagnostic) =>
      diagnostic.filename === probe.file &&
      diagnostic.labels?.some((label) => label.span.line === lineNumber),
  );
}

describe("lint rules", () => {
  it("has a probe for every rule message in .oxlintrc.json", () => {
    const probed = new Set(PROBES.map((probe) => probe.expect));
    const missing = [...new Set(collectMessages(parseJsonc(configSource)))].filter(
      (message) => !probed.has(message),
    );
    expect(missing, "add a probe that breaks each of these rules to PROBES").toEqual([]);
  });

  it.each(PROBES.filter((probe) => probe.expect !== null))("$file: $line", (probe) => {
    const found = diagnosticsAt(probe).map((d) => `${d.message} ${d.help ?? ""}`);
    expect(
      found.some((text) => text.includes(probe.expect ?? "")),
      `expected "${probe.expect}", got ${JSON.stringify(found)}`,
    ).toBe(true);
  });

  it.each(PROBES.filter((probe) => probe.expect === null))("allows $file: $line", (probe) => {
    const restricted = diagnosticsAt(probe).filter((d) =>
      /no-restricted|frontend-state|no-fixed-wait/.test(d.code),
    );
    expect(restricted.map((d) => d.help ?? d.message)).toEqual([]);
  });
});
