// Phone-sized screenshots of the app as it is in this checkout, in light and dark, for UI reviews
// that can't run a dev server of their own:
//   pnpm screenshots [path ...] [--out <folder>] [--base-url <url>] [--desktop] [--offline]
//   pnpm screenshots --scene <name> [--out <folder>] [--base-url <url>] [--desktop]
//   pnpm screenshots --readme   (retakes docs/screenshots: readme-screenshots.ts)
//   pnpm screenshots --focus-rings [path ...] [--base-url <url>]
//   pnpm screenshots --tap-targets [path ...] [--scene <name>] [--base-url <url>]
//     (with neither paths nor a scene: every page and every scene, several at once)
//
// A path can be `/lists/:first`, the demo's first list. --scene plays a scene from e2e/scenes instead
// of opening paths: a scene sets up what a path alone can't reach (your own trip, a housemate's
// change arriving) through the app and the demo's API, and captures as it goes. Add one there for
// a state your change shows, rather than writing a Playwright script of your own.
//
// Without --base-url, it builds the web app into a temp folder, starts the API from source on a
// free port to serve that build (as the Docker image does), against a fresh database of its own,
// starts the demo, and saves each page. With --base-url (e.g. http://localhost:5173), it reuses
// an already-running dev server instead. Needs Postgres: `pnpm db:up`, or without Docker (cloud
// sessions) one on localhost:5432 with the taskhold role.
//
// --offline loads every page online first, then cuts the API off and tells the app the device went
// offline, and captures the pages without reloading: the offline row shows in the dock and the
// pages come from the offline cache. A reload would need the network for the app itself in dev.
//
// --focus-rings saves no screenshots: it checks that no container clips a focus ring, and fails if
// one does (focus-rings.ts). --tap-targets saves none either: it fails when a tap can't reach a
// control across 44px on a phone (tap-targets.ts), on each path or at each of a scene's shots.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { chromium, devices, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { atMost } from "./at-most.ts";
import { checkFocusRings } from "./focus-rings.ts";
import { DEFAULT_PATHS, pagesToOpen, slug } from "./pages.ts";
import { readmeScreenshots } from "./readme-screenshots.ts";
import { LONG_SCENES, SCENES, type Scene, type SceneContext } from "./scenes.ts";
import {
  checkTapTargets,
  describeMiss,
  isAllowed,
  pageKey,
  tapTargetMisses,
} from "./tap-targets.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const API = path.join(ROOT, "apps/api");
const WEB = path.join(ROOT, "apps/web");

const SCHEMES = ["light", "dark"] as const;

type Options = {
  paths: string[];
  out: string;
  baseUrl?: string;
  desktop: boolean;
  offline: boolean;
  focusRings: boolean;
  tapTargets: boolean;
  readme: boolean;
  scene?: string;
};

function options(): Options {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string" },
      "base-url": { type: "string" },
      desktop: { type: "boolean", default: false },
      offline: { type: "boolean", default: false },
      "focus-rings": { type: "boolean", default: false },
      "tap-targets": { type: "boolean", default: false },
      readme: { type: "boolean", default: false },
      scene: { type: "string" },
    },
  });
  const stamp = Temporal.Now.instant().toString({ smallestUnit: "second" }).replaceAll(":", "-");
  for (const page of positionals) {
    if (!page.startsWith("/")) throw new Error(`"${page}" isn't a path; paths start with /`);
  }
  if (values.scene && positionals.length > 0)
    throw new Error("A scene decides what it captures; give --scene or paths, not both");
  if (values.scene && values["focus-rings"])
    throw new Error("--focus-rings checks paths; it doesn't take a scene");
  if (values.scene && values.offline) throw new Error("--offline doesn't take a scene");
  if (values.scene) loadScene(values.scene);
  const { out, "base-url": baseUrl, readme, ...others } = values;
  if (readme && (positionals.length > 0 || Object.values(others).some(Boolean)))
    throw new Error("--readme decides what it captures; it only goes with --out and --base-url");
  const folder = readme ? "docs/screenshots" : path.join("test-results/screenshots", stamp);
  return {
    paths: positionals,
    out: path.resolve(out ?? path.join(ROOT, folder)),
    baseUrl,
    desktop: values.desktop,
    offline: values.offline,
    focusRings: values["focus-rings"],
    tapTargets: values["tap-targets"],
    readme,
    scene: values.scene,
  };
}

/** A port nothing is listening on right now */
async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("Couldn't find a free port"));
      });
    });
  });
}

/** Runs a command to the end, failing with its output if it fails */
function run(command: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed:\n${result.stderr || result.stdout}`);
  }
}

/**
 * Runs a Postgres client command (createdb, dropdb) against the Postgres from compose.yaml when
 * `pnpm db:up` started it, or else against one on localhost:5432, as in cloud sessions without Docker
 */
function postgres([command, ...args]: [string, ...string[]]) {
  const docker = spawnSync("docker", ["compose", "ps", "--quiet", "postgres"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (docker.status === 0 && docker.stdout.trim()) {
    run(
      "docker",
      ["compose", "exec", "-T", "postgres", command, ...args, "--username", "taskhold"],
      ROOT,
    );
  } else {
    const env = { ...process.env, PGPASSWORD: "taskhold" };
    run(command, [...args, "--host", "localhost", "--username", "taskhold"], ROOT, env);
  }
}

/** What the API needs to run, with throwaway values for what the demo doesn't use */
function apiEnv(port: number, database: string, webRoot: string): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH,
    NODE_ENV: "production",
    PORT: String(port),
    DATABASE_URL: `postgres://taskhold:taskhold@localhost:5432/${database}`,
    BETTER_AUTH_URL: `http://localhost:${port}`,
    BETTER_AUTH_SECRET: crypto.randomUUID() + crypto.randomUUID(),
    DATA_ENCRYPTION_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64"),
    GOOGLE_CLIENT_ID: "unused",
    GOOGLE_CLIENT_SECRET: "unused",
    DEMO_MODE: "true",
    LOG_LEVEL: "warn",
    WEB_ROOT: webRoot,
  };
}

/** Starts the API and waits until it answers, failing with its output if it stops first */
async function startApi(port: number, env: NodeJS.ProcessEnv): Promise<ChildProcess> {
  const api = spawn(path.join(API, "node_modules/.bin/tsx"), ["src/index.ts"], { cwd: API, env });
  let output = "";
  api.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
  api.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
  const deadline = performance.now() + 30_000;
  while (performance.now() < deadline) {
    if (api.exitCode !== null) throw new Error(`The API stopped:\n${output}`);
    const health = await fetch(`http://localhost:${port}/api/health`).catch(() => null);
    if (health?.ok) return api;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  api.kill();
  throw new Error(`The API didn't answer within 30s:\n${output}`);
}

/** Everything the page logs as an error from here on */
function errorsOn(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/** Signs in to a demo household and returns the first list's path */
async function startDemo(page: Page): Promise<string | null> {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.waitForURL(/\/lists/);
  const firstList = page.getByRole("main").locator('a[href^="/lists/"]').first();
  await firstList.waitFor();
  return firstList.getAttribute("href");
}

/**
 * Hides the demo's banner ("Demo household, deleted in 24 hours") on every page from now on, so the
 * screens look as they do in a real household. A constructed stylesheet, since the app's Content
 * Security Policy blocks <style> tags; it applies to a banner that renders after the page loads too.
 */
async function hideDemoBanner(context: BrowserContext) {
  await context.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('aside[aria-label="Demo"] { display: none !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/**
 * Cuts the app off from the API and tells it the device is offline, as on a flight. The app's own
 * files still load, which Vite's dev server needs; the window's offline event is what the app
 * listens to. Lasts until the page reloads, so capture() moves between pages without reloading.
 */
async function goOffline(page: Page) {
  await page.route("**/api/**", (route) => route.abort("internetdisconnected"));
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    window.dispatchEvent(new Event("offline"));
  });
  // The offline row shows after 2s offline (lib/connection-row.ts)
  await page.waitForTimeout(2500);
}

/** Moves to a path inside the app without loading a new page, as tapping a link does */
async function navigateInApp(page: Page, pagePath: string) {
  await page.evaluate((to) => {
    history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, pagePath);
}

/**
 * Opens a path, waits for it to settle (content, fonts, entrance animations), and saves the whole
 * page. The window is made as tall as the page first: a full-page screenshot of a phone-height
 * window leaves fixed bars (the nav, the dock) partway down a long page, over its content.
 */
async function capture(page: Page, pagePath: string, file: string, inApp = false) {
  if (inApp) await navigateInApp(page, pagePath);
  else await page.goto(pagePath);
  await page.getByRole("main").waitFor();
  await captureHere(page, file);
}

/** Saves the whole page as it is now, without moving or reloading it */
async function captureHere(page: Page, file: string) {
  const phone = page.viewportSize() ?? { width: 412, height: 839 };
  await page.evaluate(() => document.fonts.ready);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: phone.width, height: Math.max(phone.height, height) });
  await page.waitForTimeout(500);
  await page.screenshot({ path: file, animations: "disabled" });
  await page.setViewportSize(phone);
}

/** The scene of that name in e2e/scenes, listing the scenes there are when there's none */
function loadScene(name: string): Scene {
  const scene = SCENES[name];
  if (!scene) {
    const names = Object.keys(SCENES).join(", ");
    throw new Error(`There's no scene "${name}" in e2e/scenes.ts; there are: ${names}`);
  }
  return scene;
}

/** Plays a scene once, handing it what to do at each shot, and the demo's housemate */
async function playScene(
  page: Page,
  name: string,
  firstList: string | null,
  shot: SceneContext["shot"],
) {
  const scene = loadScene(name);
  await page.goto("/lists");
  await page.getByRole("main").waitFor();
  await scene(page, {
    firstList,
    shot,
    housemate: async (does) => {
      const action: unknown = await page.evaluate(
        async (query) => {
          const response = await fetch(`/api/demo/housemate${query}`, { method: "POST" });
          if (!response.ok) throw new Error(`The housemate didn't act: ${response.status}`);
          return response.json() as Promise<unknown>;
        },
        does ? `?does=${does}` : "",
      );
      if (!isRecord(action) || typeof action.action !== "string" || typeof action.item !== "string")
        throw new Error(`The housemate's answer isn't an action: ${JSON.stringify(action)}`);
      return { action: action.action, item: action.item };
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function screenshots(
  baseURL: string,
  { paths, out, desktop, offline, scene, readme }: Options,
): Promise<string[]> {
  // CHROMIUM_PATH: a Chromium installed outside Playwright, as in cloud sessions
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const contextOptions = desktop
      ? { viewport: { width: 1280, height: 800 }, baseURL }
      : { ...devices["Pixel 7"], baseURL };
    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();
    const errors = errorsOn(page);
    const firstList = await startDemo(page);
    await hideDemoBanner(context);
    if (readme) {
      const taken = await readmeScreenshots(page, firstList, out);
      if (errors.length > 0) throw new Error(`The page logged errors:\n${errors.join("\n")}`);
      return taken;
    }
    const files: string[] = [];
    if (scene) {
      await playScene(page, scene, firstList, async (shotName, shotOptions) => {
        for (const colorScheme of SCHEMES) {
          await page.emulateMedia({ colorScheme });
          const suffix = [colorScheme, desktop && "desktop"].filter(Boolean).join(".");
          const file = path.join(out, `${scene}-${shotName}.${suffix}.png`);
          if (shotOptions?.viewport) {
            await page.waitForTimeout(300);
            await page.screenshot({ path: file, animations: "disabled" });
          } else {
            await captureHere(page, file);
          }
          files.push(file);
        }
      });
      if (errors.length > 0) throw new Error(`The page logged errors:\n${errors.join("\n")}`);
      return files;
    }
    const pages = pagesToOpen(paths, firstList);
    if (offline) {
      for (const pagePath of pages)
        await page.goto(pagePath).then(() => page.getByRole("main").waitFor());
      await goOffline(page);
    }
    for (const colorScheme of SCHEMES) {
      await page.emulateMedia({ colorScheme });
      for (const pagePath of pages) {
        const suffix = [colorScheme, desktop && "desktop", offline && "offline"].filter(Boolean);
        const file = path.join(out, `${slug(pagePath)}.${suffix.join(".")}.png`);
        await capture(page, pagePath, file, offline);
        files.push(file);
      }
    }
    // Offline, the app logs each API call it couldn't make
    if (errors.length > 0 && !offline)
      throw new Error(`The page logged errors:\n${errors.join("\n")}`);
    return files;
  } finally {
    await browser.close();
  }
}

/** Fails, listing each ring, if a container clips any focus ring */
async function focusRings(baseURL: string, { paths }: Options) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const clipped = await checkFocusRings(
      browser,
      baseURL,
      // It checks the first list on every run
      paths.length > 0 ? paths.filter((pagePath) => !pagePath.includes(":first")) : DEFAULT_PATHS,
      startDemo,
    );
    if (clipped.length > 0) {
      throw new Error(
        `A container clips these focus rings; give each room as apps/web/DESIGN.md (Focus) says:\n${clipped.join("\n")}`,
      );
    }
    console.log("No focus ring is clipped.");
  } finally {
    await browser.close();
  }
}

/**
 * Plays a scene and measures the controls at each of its shots, as `<scene> <shot>: <miss>`, with
 * the allowlist entries it needed (`<page>: "<control>"`), which aren't stale for being off the paths
 */
async function sceneTapTargets(page: Page, scene: string, firstList: string | null) {
  const misses: string[] = [];
  const allowed = new Set<string>();
  await playScene(page, scene, firstList, async (shotName) => {
    const key = pageKey(new URL(page.url()).pathname);
    for (const miss of await tapTargetMisses(page)) {
      if (isAllowed(key, miss)) allowed.add(`${key}: "${miss.control}"`);
      else misses.push(`${scene} ${shotName} (${key}): ${describeMiss(miss)}`);
    }
  });
  return { misses, allowed };
}

/**
 * Measures in a demo household of its own, which it ends afterwards: the server allows only a few
 * demos from one address at a time (DEMOS_PER_IP in demo.service.ts)
 */
async function inFreshDemo<T>(
  browser: Browser,
  baseURL: string,
  measure: (page: Page, firstList: string | null) => Promise<T>,
): Promise<T> {
  const context = await browser.newContext({ ...devices["Pixel 7"], baseURL });
  try {
    const page = await context.newPage();
    const firstList = await startDemo(page);
    await hideDemoBanner(context);
    const result = await measure(page, firstList);
    await page.evaluate(() => fetch("/api/demo", { method: "DELETE" }));
    return result;
  } finally {
    await context.close();
  }
}

/**
 * Households measured at once: scenes mostly wait on animations. One below DEMOS_PER_IP, which
 * counts a demo until it ends.
 */
const HOUSEHOLDS_AT_ONCE = 4;

/**
 * Fails, listing each control, if a tap can't reach any control across 44px on a phone. Measures
 * the given paths, or the given scene. With neither, every page and every scene, several at once,
 * each scene in a household of its own, since a scene changes what's in it.
 */
async function tapTargets(baseURL: string, { paths, scene }: Options) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const every = new Set([...LONG_SCENES, ...Object.keys(SCENES)]);
    const scenes = scene ? [scene] : paths.length > 0 ? [] : [...every];
    const onPages = async (page: Page, firstList: string | null) => ({
      allowed: new Set<string>(),
      ...(await checkTapTargets(page, pagesToOpen(paths, firstList))),
    });
    const inScene = (name: string) => async (page: Page, firstList: string | null) => ({
      fixed: [],
      ...(await sceneTapTargets(page, name, firstList)),
    });
    const measured = await atMost(
      HOUSEHOLDS_AT_ONCE,
      [...(scene ? [] : [onPages]), ...scenes.map(inScene)].map(
        (measure) => () => inFreshDemo(browser, baseURL, measure),
      ),
    );
    const misses = measured.flatMap((each) => each.misses);
    const usedByScenes = measured.flatMap((each) => [...each.allowed]);
    // An entry names the start of a control's name: `/lists/:id: "Buy again` covers "Buy again, 2…"
    const usedOnScene = (entry: string) =>
      usedByScenes.some((used) => used.startsWith(entry.slice(0, -1)));
    const fixed = measured.flatMap((each) => each.fixed).filter((entry) => !usedOnScene(entry));
    const problems = [
      misses.length > 0 &&
        `A tap can't reach these controls across 44px (apps/web/PRODUCT.md). Give each a bigger hit area, as Button's sm size does (apps/web/DESIGN.md):\n${misses.join("\n")}`,
      fixed.length > 0 &&
        `These now take taps across 44px; take them out of e2e/tap-target-allowlist.json:\n${fixed.join("\n")}`,
    ].filter(Boolean);
    if (problems.length > 0) throw new Error(problems.join("\n\n"));
    console.log("Every control takes taps across 44px.");
  } finally {
    await browser.close();
  }
}

async function shoot(baseURL: string, opts: Options) {
  if (opts.focusRings) return focusRings(baseURL, opts);
  if (opts.tapTargets) return tapTargets(baseURL, opts);
  console.log(`Taking screenshots against ${baseURL}…`);
  const files = await screenshots(baseURL, opts);
  console.log(`Saved ${files.length} screenshots:\n${files.join("\n")}`);
}

async function main() {
  const opts = options();
  if (!opts.focusRings && !opts.tapTargets) mkdirSync(opts.out, { recursive: true });
  if (opts.baseUrl) {
    await shoot(opts.baseUrl, opts);
    return;
  }
  const port = await freePort();
  const database = `taskhold_screenshots_${port}`;
  const temp = mkdtempSync(path.join(tmpdir(), "taskhold-screenshots-"));
  const webRoot = path.join(temp, "web");
  let api: ChildProcess | undefined;
  try {
    console.log("Building the web app…");
    const vite = path.join(WEB, "node_modules/.bin/vite");
    run(vite, ["build", "--outDir", webRoot, "--emptyOutDir", "--logLevel", "warn"], WEB);

    console.log(`Starting the API on port ${port}…`);
    postgres(["createdb", database]);
    const env = apiEnv(port, database, webRoot);
    run(path.join(API, "node_modules/.bin/tsx"), ["src/db/migrate.ts"], API, env);
    api = await startApi(port, env);

    await shoot(`http://localhost:${port}`, opts);
  } finally {
    api?.kill("SIGTERM");
    // Waits for the API to let go of the database, so it can be dropped
    if (api && api.exitCode === null) await new Promise((resolve) => api?.once("exit", resolve));
    postgres(["dropdb", "--if-exists", "--force", database]);
    rmSync(temp, { recursive: true, force: true });
  }
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
