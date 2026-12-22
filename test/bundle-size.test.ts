// Keeps the web app's first load small: builds it, and fails if what a phone downloads before the
// first paint, or what the service worker keeps on the device, grows past its budget.
// lint/bundle-size-allowlist.json lets a measure stay over its ceiling, shrink-only: once one drops
// a step below its cap, tighten the cap; once it's under the ceiling, remove the entry.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const WEB = path.join(ROOT, "apps/web");
const ALLOWLIST = "lint/bundle-size-allowlist.json";

type Measure = "entry-chunk" | "first-load-js" | "precache";

/**
 * Each measure's ceiling, and how far it must fall below an allowlisted cap before the cap is
 * tightened. Gzipped JavaScript is in kB (1,000 bytes) as Vite reports it; the precache in KiB as
 * vite-plugin-pwa reports it.
 */
const BUDGETS: Record<Measure, { ceiling: number; step: number; unit: string; what: string }> = {
  "entry-chunk": {
    ceiling: 110,
    step: 1,
    unit: "kB gzipped",
    what: "the entry chunk (index-*.js)",
  },
  "first-load-js": {
    ceiling: 110,
    step: 5,
    unit: "kB gzipped",
    what: "the JavaScript index.html loads before the first paint (the entry and every modulepreload)",
  },
  precache: {
    ceiling: 1200,
    step: 25,
    unit: "KiB",
    what: "the PWA precache (apps/web/offline-files.ts)",
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isMeasure(value: unknown): value is Measure {
  return typeof value === "string" && Object.hasOwn(BUDGETS, value);
}

/** A build `pnpm verify` made of this checkout for this run, so it isn't built twice */
const PREBUILT = process.env.VERIFY_WEB_BUILD;

let dist = PREBUILT ?? "";

function read(file: string): Buffer {
  return readFileSync(path.join(dist, file));
}

const gzippedKb = (files: string[]) =>
  files.reduce((sum, file) => sum + gzipSync(read(file)).length, 0) / 1000;

/** What the build measures, the way a phone meets it */
function measure(): Record<Measure, number> {
  const html = read("index.html").toString("utf8");
  const entry = [...html.matchAll(/<script\b[^>]*\bsrc="\/([^"]+\.js)"/g)].map((m) => m[1] ?? "");
  const preloaded = [...html.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*href="\/([^"]+)"/g)].map(
    (m) => m[1] ?? "",
  );
  expect(entry, "index.html loads one entry script").toHaveLength(1);
  // What the service worker precaches, as vite.config.ts writes it for the What's new page
  const precached: unknown = JSON.parse(read("sw-files.json").toString("utf8"));
  if (!Array.isArray(precached)) throw new Error("sw-files.json must be a JSON array");
  const precacheBytes = precached.reduce<number>(
    (sum, file: unknown) => sum + (isRecord(file) && typeof file.size === "number" ? file.size : 0),
    0,
  );
  return {
    "entry-chunk": gzippedKb(entry),
    "first-load-js": gzippedKb([...entry, ...preloaded]),
    precache: precacheBytes / 1024,
  };
}

function allowlistProblems(actual: Record<Measure, number>, caps: Map<Measure, number>): string[] {
  const raw: unknown = JSON.parse(readFileSync(path.join(ROOT, ALLOWLIST), "utf8"));
  if (!Array.isArray(raw)) return [`${ALLOWLIST} must be a JSON array`];
  const problems: string[] = [];
  for (const entry of raw) {
    if (
      !isRecord(entry) ||
      !isMeasure(entry.measure) ||
      typeof entry.max !== "number" ||
      typeof entry.reason !== "string"
    ) {
      problems.push(`malformed entry: ${JSON.stringify(entry)}`);
      continue;
    }
    const { measure: name, max, reason } = entry;
    const { ceiling, step, unit } = BUDGETS[name];
    if (!reason.trim()) problems.push(`${name}: missing reason`);
    if (caps.has(name)) problems.push(`${name}: duplicate allowlist entry`);
    caps.set(name, max);
    const now = `${actual[name].toFixed(1)} ${unit}`;
    if (max <= ceiling) {
      problems.push(
        `${name}: max must be over the ${ceiling} ${unit} ceiling, or remove the entry`,
      );
    } else if (actual[name] <= ceiling) {
      problems.push(
        `${name}: now ${now}, within the ${ceiling} ${unit} ceiling; remove it from ${ALLOWLIST}`,
      );
    } else if (actual[name] <= max - step) {
      problems.push(`${name}: shrunk to ${now} (cap is ${max}); tighten max in ${ALLOWLIST}`);
    }
  }
  return problems;
}

describe("web app bundle size", () => {
  beforeAll(() => {
    if (PREBUILT) return;
    dist = mkdtempSync(path.join(tmpdir(), "taskhold-bundle-size-"));
    // The production build, as the Docker image makes it; into a folder of its own, so a stale
    // apps/web/dist is never measured
    execFileSync(
      path.join(WEB, "node_modules/.bin/vite"),
      ["build", "--outDir", dist, "--emptyOutDir", "--logLevel", "error"],
      // Vitest sets NODE_ENV to test, which would bundle React's development build
      {
        cwd: WEB,
        stdio: ["ignore", "ignore", "inherit"],
        env: { ...process.env, NODE_ENV: "production" },
      },
    );
  }, 180_000);
  afterAll(() => {
    if (dist && !PREBUILT) rmSync(dist, { recursive: true, force: true });
  });

  it(`keeps the first load within its budgets and ${ALLOWLIST} shrink-only`, () => {
    const actual = measure();
    const caps = new Map<Measure, number>();
    const problems = allowlistProblems(actual, caps);

    for (const name of Object.keys(BUDGETS).filter(isMeasure)) {
      const { ceiling, unit, what } = BUDGETS[name];
      const cap = caps.get(name) ?? ceiling;
      if (actual[name] > cap) {
        const limit = caps.has(name)
          ? `its allowlisted cap of ${cap}`
          : `the ${ceiling} ${unit} ceiling`;
        problems.push(
          `${name}: ${what} is ${actual[name].toFixed(1)} ${unit}, over ${limit}. Load what the first paint doesn't need with a dynamic import (apps/web/app-chunks.ts)`,
        );
      }
    }

    expect(problems, "keep the first load small and the allowlist shrink-only").toEqual([]);
  });
});

describe("icon weights", () => {
  // apps/web/icon-weights.ts drops these from every icon in the build, so they would draw nothing
  it("asks for no icon weight the build leaves out", () => {
    const files = readdirSync(path.join(WEB, "src"), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
      .map((entry) => path.join(entry.parentPath, entry.name));
    const used = files.filter((file) =>
      /weight\s*[=:]\s*\{?\s*["'](?:thin|light)["']/.test(readFileSync(file, "utf8")),
    );
    expect(
      used.map((file) => path.relative(ROOT, file)),
      "use regular, bold, fill or duotone: apps/web/icon-weights.ts drops thin and light",
    ).toEqual([]);
  });
});
