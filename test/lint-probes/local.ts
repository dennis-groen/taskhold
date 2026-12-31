import type { Probe } from "./probe.ts";

const API = "apps/api/src";
const WEB = "apps/web/src";

export const LOCAL_PROBES: Probe[] = [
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
    file: `${WEB}/lib/carried-probe.ts`,
    line: `let timer = 0; let count = 0; export function start() { timer = 1; count++; return () => { timer = 0; }; }`,
    expect: null,
  },
  {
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
