import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, gzipSync } from "node:zlib";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const WEB = path.join(ROOT, "apps/web");

const MAX_ENTRY_KB = 110;
const MAX_FIRST_LOAD_KB = 200;
const MAX_OFFLINE_DOWNLOAD_KIB = 750;
const MAX_UNMAPPED_BYTES = 5000;

const OFFLINE_PACKAGES = [
  "@base-ui/react",
  "@base-ui/utils",
  "@floating-ui/core",
  "@floating-ui/dom",
  "@floating-ui/react-dom",
  "@floating-ui/utils",
  "@phosphor-icons/react",
  "@tanstack/history",
  "@tanstack/query-core",
  "@tanstack/query-persist-client-core",
  "@tanstack/react-query",
  "@tanstack/react-router",
  "@tanstack/react-store",
  "@tanstack/router-core",
  "@tanstack/store",
  "class-variance-authority",
  "clsx",
  "cn",
  "hono",
  "react",
  "react-dom",
  "scheduler",
  "sonner",
  "temporal-polyfill",
  "temporal-utils",
  "use-sync-external-store",
  "workbox-window",
];

const compress = promisify(brotliCompress);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

let dist = "";

function read(file: string): Buffer {
  return readFileSync(path.join(dist, file));
}

const gzippedKb = (files: string[]) =>
  files.reduce((sum, file) => sum + gzipSync(read(file)).length, 0) / 1000;

function firstLoad(): { entry: string[]; all: string[] } {
  const html = read("index.html").toString("utf8");
  const entry = [...html.matchAll(/<script\b[^>]*\bsrc="\/([^"]+\.js)"/g)].map((m) => m[1] ?? "");
  const preloaded = [...html.matchAll(/<link\b[^>]*rel="modulepreload"[^>]*href="\/([^"]+)"/g)].map(
    (m) => m[1] ?? "",
  );
  expect(entry, "index.html loads one entry script").toHaveLength(1);
  return { entry, all: [...entry, ...preloaded] };
}

function offlineFiles(): string[] {
  const files: unknown = JSON.parse(read("sw-files.json").toString("utf8"));
  if (!Array.isArray(files)) throw new Error("sw-files.json must be a JSON array");
  return files.map((file: unknown) => {
    if (!isRecord(file) || typeof file.url !== "string") {
      throw new Error(`sw-files.json has a malformed file: ${JSON.stringify(file)}`);
    }
    return file.url;
  });
}

async function downloadKib(files: string[]): Promise<number> {
  const sizes = await Promise.all(
    files.map(async (file) => {
      const source = read(file);
      return /\.(?:js|css)$/.test(file) ? (await compress(source)).length : source.length;
    }),
  );
  return sizes.reduce((sum, size) => sum + size, 0) / 1024;
}

function sourcesOf(script: string): string[] {
  if (!existsSync(path.join(dist, `${script}.map`))) {
    expect(
      read(script).length,
      `${script} has no source map to read its packages from`,
    ).toBeLessThan(MAX_UNMAPPED_BYTES);
    return [];
  }
  const map: unknown = JSON.parse(read(`${script}.map`).toString("utf8"));
  if (!isRecord(map) || !Array.isArray(map.sources)) {
    throw new Error(`${script}.map lists no sources`);
  }
  return map.sources.filter((source) => typeof source === "string");
}

function packagesIn(scripts: string[]): string[] {
  const names = scripts
    .flatMap(sourcesOf)
    .map((source) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(source)?.[1])
    .filter((name) => name !== undefined);
  return [...new Set(names)].toSorted();
}

function builtScripts(): string[] {
  return readdirSync(path.join(dist, "assets")).filter((file) => file.endsWith(".js"));
}

describe("web app bundle size", () => {
  beforeAll(() => {
    dist = mkdtempSync(path.join(tmpdir(), "taskhold-bundle-size-"));
    execFileSync(
      path.join(WEB, "node_modules/.bin/vite"),
      ["build", "--outDir", dist, "--emptyOutDir", "--logLevel", "error", "--sourcemap", "hidden"],
      {
        cwd: WEB,
        stdio: ["ignore", "ignore", "inherit"],
        env: { ...process.env, NODE_ENV: "production" },
      },
    );
  }, 180_000);
  afterAll(() => {
    if (dist) rmSync(dist, { recursive: true, force: true });
  });

  it("keeps only the listed packages offline", () => {
    const scripts = offlineFiles().filter((file) => file.endsWith(".js"));
    expect(
      packagesIn(scripts),
      "a package started or stopped being downloaded by every phone for offline use. Load one that isn't needed offline with a dynamic import and leave it out (apps/web/offline-files.ts); otherwise update OFFLINE_PACKAGES",
    ).toEqual(OFFLINE_PACKAGES);
  });

  it(`downloads at most ${MAX_OFFLINE_DOWNLOAD_KIB} KiB for offline use`, async () => {
    expect(
      await downloadKib(offlineFiles()),
      "KiB a phone downloads for offline use, compressed. Keep rarely used pages only once they're opened (LATER_MODULES in apps/web/offline-files.ts) rather than squeezing code to fit",
    ).toBeLessThanOrEqual(MAX_OFFLINE_DOWNLOAD_KIB);
  }, 30_000);

  it(`loads at most ${MAX_FIRST_LOAD_KB} kB of JavaScript before the first paint`, () => {
    const { entry, all } = firstLoad();
    const hint =
      "kB gzipped. Load what the first paint doesn't need with a dynamic import (apps/web/app-chunks.ts)";
    expect(gzippedKb(entry), `the entry chunk, ${hint}`).toBeLessThanOrEqual(MAX_ENTRY_KB);
    expect(gzippedKb(all), `the entry and every modulepreload, ${hint}`).toBeLessThanOrEqual(
      MAX_FIRST_LOAD_KB,
    );
  });

  it("names no script inside another, so an update downloads only the ones that changed", () => {
    const scripts = builtScripts();
    const naming = scripts.filter((file) => {
      const code = read(path.join("assets", file)).toString("utf8");
      return scripts.some((other) => other !== file && code.includes(other));
    });
    expect(
      naming,
      "these scripts hold another's hashed name, so they change whenever it does. Imports go through the import map (build.chunkImportMap in apps/web/vite.config.ts)",
    ).toEqual([]);
  });

  it("lets the import map run: allowed by the policy, and before the first module", () => {
    const html = read("index.html").toString("utf8");
    const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? "";
    const inline = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
    expect(
      inline.filter(([, body = ""]) => {
        const hash = createHash("sha256").update(body).digest("base64");
        return !policy.includes(`'sha256-${hash}'`);
      }),
      "every inline script's hash is in the policy (apps/web/content-security-policy.ts)",
    ).toEqual([]);
    const map = html.indexOf('<script type="importmap">');
    expect(map, "index.html has an import map").toBeGreaterThan(-1);
    expect(map).toBeLessThan(html.search(/<script type="module"|<link rel="modulepreload"/));
  });
});

describe("icon weights", () => {
  it("draws no icon in a weight that is not part of the design", () => {
    const files = readdirSync(path.join(WEB, "src"), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
      .map((entry) => path.join(entry.parentPath, entry.name));
    const used = files.filter((file) =>
      /weight\s*[=:]\s*\{?\s*["'](?:thin|light)["']/.test(readFileSync(file, "utf8")),
    );
    expect(
      used.map((file) => path.relative(ROOT, file)),
      "use regular, bold, fill or duotone, which the app draws its icons in",
    ).toEqual([]);
  });
});
