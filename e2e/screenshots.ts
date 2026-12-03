// Phone-sized screenshots of the app as it is in this checkout, in light and dark, for UI reviews
// that can't run a dev server of their own:
//   pnpm screenshots [path ...] [--out <folder>] [--base-url <url>] [--desktop]
//
// Without --base-url, it builds the web app into a temp folder, starts the API from source on a
// free port to serve that build (as the Docker image does), against a fresh database of its own,
// starts the demo, and saves each page. With --base-url (e.g. http://localhost:5173), it reuses
// an already-running dev server instead. Needs Postgres: `pnpm db:up`.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { chromium, devices, type BrowserContext, type Page } from "@playwright/test";

const ROOT = path.resolve(import.meta.dirname, "..");
const API = path.join(ROOT, "apps/api");
const WEB = path.join(ROOT, "apps/web");

/** Every page in the demo household; the first list's page is added once the demo has one */
const DEFAULT_PATHS = [
  "/lists",
  "/chores",
  "/meals",
  "/personal",
  "/household",
  "/household/info",
  "/household/appearance",
  "/household/notifications",
  "/household/account",
  "/invite",
];
const SCHEMES = ["light", "dark"] as const;

type Options = { paths: string[]; out: string; baseUrl?: string; desktop: boolean };

function options(): Options {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string" },
      "base-url": { type: "string" },
      desktop: { type: "boolean", default: false },
    },
  });
  const stamp = Temporal.Now.instant().toString({ smallestUnit: "second" }).replaceAll(":", "-");
  for (const page of positionals) {
    if (!page.startsWith("/")) throw new Error(`"${page}" isn't a path; paths start with /`);
  }
  return {
    paths: positionals,
    out: path.resolve(values.out ?? path.join(ROOT, "test-results/screenshots", stamp)),
    baseUrl: values["base-url"],
    desktop: values.desktop,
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

/** The Postgres from docker-compose.yml, as `pnpm db:up` starts it */
function postgres(args: string[]) {
  run("docker", ["compose", "exec", "-T", "postgres", ...args, "--username", "taskhold"], ROOT);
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
    sheet.replaceSync('main > aside[aria-label="Demo"] { display: none !important; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

/**
 * Opens a path, waits for it to settle (content, fonts, entrance animations), and saves the whole
 * page. The window is made as tall as the page first: a full-page screenshot of a phone-height
 * window leaves fixed bars (the nav, the dock) partway down a long page, over its content.
 */
async function capture(page: Page, pagePath: string, file: string) {
  const phone = page.viewportSize() ?? { width: 412, height: 839 };
  await page.goto(pagePath);
  await page.getByRole("main").waitFor();
  await page.evaluate(() => document.fonts.ready);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: phone.width, height: Math.max(phone.height, height) });
  await page.waitForTimeout(500);
  await page.screenshot({ path: file, animations: "disabled" });
  await page.setViewportSize(phone);
}

/** "/household/info" as "household-info", and ids as "id", so each file says which page it is */
const slug = (pagePath: string) =>
  pagePath
    .replaceAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "id")
    .replaceAll(/^\/+|\/+$/g, "")
    .replaceAll(/[^a-zA-Z0-9]+/g, "-") || "home";

async function screenshots(baseURL: string, { paths, out, desktop }: Options): Promise<string[]> {
  const browser = await chromium.launch();
  try {
    const contextOptions = desktop
      ? { viewport: { width: 1280, height: 800 }, baseURL }
      : { ...devices["Pixel 7"], baseURL };
    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();
    const errors = errorsOn(page);
    const firstList = await startDemo(page);
    await hideDemoBanner(context);
    const pages = paths.length > 0 ? paths : [...DEFAULT_PATHS, ...(firstList ? [firstList] : [])];
    const files: string[] = [];
    for (const colorScheme of SCHEMES) {
      await page.emulateMedia({ colorScheme });
      for (const pagePath of pages) {
        const suffix = desktop ? `${colorScheme}.desktop` : colorScheme;
        const file = path.join(out, `${slug(pagePath)}.${suffix}.png`);
        await capture(page, pagePath, file);
        files.push(file);
      }
    }
    if (errors.length > 0) throw new Error(`The page logged errors:\n${errors.join("\n")}`);
    return files;
  } finally {
    await browser.close();
  }
}

async function main() {
  const opts = options();
  mkdirSync(opts.out, { recursive: true });
  if (opts.baseUrl) {
    console.log(`Taking screenshots against ${opts.baseUrl}…`);
    const files = await screenshots(opts.baseUrl, opts);
    console.log(`Saved ${files.length} screenshots:\n${files.join("\n")}`);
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

    console.log("Taking screenshots…");
    const files = await screenshots(`http://localhost:${port}`, opts);
    console.log(`Saved ${files.length} screenshots:\n${files.join("\n")}`);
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
