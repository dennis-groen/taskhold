// Keeps what the Docker image ships of the API small and working: builds the API's bundle
// (apps/api/rolldown.config.ts), deploys it the way the Dockerfile does, and checks its size, that
// it needs no packages beside it, and that Sentry still hears about an unexpected error.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const MAX_DEPLOY_MB = 15;

let deploy = "";

function sizeOf(dir: string): number {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .reduce((sum, entry) => sum + statSync(path.join(entry.parentPath, entry.name)).size, 0);
}

function entriesOf(dir: string): string[] {
  try {
    return readdirSync(dir).filter((name) => !name.startsWith("."));
  } catch {
    return [];
  }
}

/** The packages installed in a node_modules folder ("@scope/name" for scoped ones) */
function packagesIn(nodeModules: string): string[] {
  return entriesOf(nodeModules).flatMap((name) =>
    name.startsWith("@")
      ? entriesOf(path.join(nodeModules, name)).map((inner) => `${name}/${inner}`)
      : [name],
  );
}

function pnpm(...args: string[]) {
  execFileSync("pnpm", ["--filter", "@taskhold/api", ...args], {
    cwd: ROOT,
    stdio: ["ignore", "ignore", "inherit"],
  });
}

describe("the API's deploy", () => {
  beforeAll(() => {
    deploy = mkdtempSync(path.join(tmpdir(), "taskhold-api-deploy-"));
    pnpm("build");
    // As the Dockerfile does: the package's files (dist and drizzle) and its production
    // dependencies. The folder must not exist yet.
    rmSync(deploy, { recursive: true });
    pnpm("deploy", "--prod", "--legacy", deploy);
  }, 120_000);
  afterAll(() => {
    if (deploy) rmSync(deploy, { recursive: true, force: true });
  });

  it(`stays within ${MAX_DEPLOY_MB} MB`, () => {
    const mb = sizeOf(deploy) / 1024 / 1024;
    expect(
      mb,
      `the deploy (bundle, source maps, migrations and node_modules) is ${mb.toFixed(1)} MB: bundle what was added rather than installing it, or leave out what the app doesn't use`,
    ).toBeLessThanOrEqual(MAX_DEPLOY_MB);
  });

  it("bundles every package, and leaves pino-pretty out", () => {
    expect(
      packagesIn(path.join(deploy, "node_modules")),
      "apps/api's dependencies are installed next to the bundle: bundle them (devDependencies) unless one can't be",
    ).toEqual([]);
    // Pretty logs are for development: the bundle only loads pino-pretty if asked to
    const bundle = readFileSync(path.join(deploy, "dist/index.js"), "utf8");
    expect(bundle).toMatch(/import\(\s*["'`]pino-pretty["'`]\s*\)/);
  });

  describe("Sentry", () => {
    let sentry: Server;
    let api: ChildProcess | undefined;
    const envelopes: string[] = [];

    beforeAll(async () => {
      // A Sentry of our own that keeps whatever the API sends it
      sentry = createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on("data", (chunk: Buffer) => chunks.push(chunk));
        req.on("end", () => {
          const body = Buffer.concat(chunks);
          const gzipped = req.headers["content-encoding"] === "gzip";
          envelopes.push((gzipped ? gunzipSync(body) : body).toString("utf8"));
          res.end("{}");
        });
      }).listen(0, "127.0.0.1");
      await once(sentry, "listening");
    });
    afterAll(async () => {
      if (api && api.exitCode === null) {
        api.kill("SIGTERM");
        await once(api, "exit");
      }
      sentry.close();
    });

    it("hears about a route's unexpected error, with its stack in src/, and nothing people sent", async () => {
      const sentryPort = portOf(sentry);
      const port = await freePort();
      const origin = `http://127.0.0.1:${port}`;
      // Started as the Dockerfile starts it. Nothing listens on the database's port, so a route
      // that reads it fails the way an outage would.
      api = spawn("node", ["--enable-source-maps", "dist/index.js"], {
        cwd: deploy,
        stdio: ["ignore", "ignore", "inherit"],
        env: {
          PATH: process.env.PATH,
          NODE_ENV: "production",
          PORT: String(port),
          LOG_LEVEL: "silent",
          DATABASE_URL: `postgres://taskhold:taskhold@127.0.0.1:${await freePort()}/taskhold`,
          BETTER_AUTH_URL: origin,
          BETTER_AUTH_SECRET: "a-test-secret-that-is-long-enough-1234567890",
          DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
          GOOGLE_CLIENT_ID: "test",
          GOOGLE_CLIENT_SECRET: "test",
          DEMO_MODE: "true",
          SENTRY_DSN: `http://public@127.0.0.1:${sentryPort}/1`,
          // Not "production", which only samples some requests' traces
          SENTRY_ENVIRONMENT: "test",
        },
      });

      await until(
        "the API to answer /api/health",
        async () => (await fetch(`${origin}/api/health`).catch(() => null))?.ok,
      );
      const response = await fetch(`${origin}/api/demo`, {
        method: "POST",
        headers: { Origin: origin },
      });
      expect(response.status).toBe(500);

      const event = await until("Sentry to receive the error", () =>
        envelopes.map(errorEvent).find((found) => found?.transaction === "POST /api/demo"),
      );
      const [exception] = event.exception.values;
      expect(exception?.value).toMatch(/ECONNREFUSED/);
      const files = exception?.stacktrace.frames.map((frame) => frame.filename) ?? [];
      expect(files.some((file) => file.endsWith("/src/features/demo/demo.routes.ts"))).toBe(true);

      // What people send stays out of Sentry: a body the API reads, a query string, the page a
      // request came from, a cookie, and an invite code in the path
      const headers = {
        Origin: origin,
        "Content-Type": "application/json",
        Referer: `${origin}/join/secret-referer`,
        Cookie: "note=secret-cookie",
      };
      await fetch(`${origin}/api/auth/sign-in/social?code=secret-query`, {
        method: "POST",
        headers,
        body: JSON.stringify({ provider: "google", callbackURL: "/secret-body" }),
      });
      await fetch(`${origin}/api/households/invites/secret-invite/preview`, {
        method: "POST",
        headers,
      });
      // Their traces have arrived, so the check below had something to find
      await until("Sentry to receive both requests' traces", () => {
        const sent = envelopes.join("\n");
        return sent.includes("/api/auth/sign-in/social") && /\/invites\/[^/]+\/preview/.test(sent);
      });
      expect(envelopes.join("\n").match(/secret-\w+/g)).toBeNull();
    }, 45_000);
  });
});

type ErrorEvent = {
  transaction?: string;
  exception: { values: { value?: string; stacktrace: { frames: { filename: string }[] } }[] };
};

/** The error event in a Sentry envelope (a header line, then an item header and payload per item) */
function errorEvent(envelope: string): ErrorEvent | undefined {
  const lines = envelope.split("\n");
  for (let i = 1; i + 1 < lines.length; i += 2) {
    const header: unknown = JSON.parse(lines[i] ?? "{}");
    const payload: unknown = JSON.parse(lines[i + 1] ?? "{}");
    if (isRecord(header) && header.type === "event" && isErrorEvent(payload)) return payload;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Enough of an event's shape for the test to read it: its fields fail the test if wrong */
function isErrorEvent(value: unknown): value is ErrorEvent {
  return isRecord(value) && isRecord(value.exception) && Array.isArray(value.exception.values);
}

function portOf(server: Server): number {
  const address = server.address();
  if (typeof address !== "object" || address === null) throw new Error("not listening on a port");
  return address.port;
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = portOf(server);
  server.close();
  return port;
}

/** Polls until `check` returns something truthy, and returns it */
async function until<T>(
  what: string,
  check: () => T | Promise<T>,
  timeoutMs = 20_000,
): Promise<NonNullable<T>> {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const result = await check();
    if (result) return result;
    if (performance.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
