// Runs the app on this machine without Docker, for pnpm screenshots and pnpm test:e2e: a free port, a
// database of its own, and the API serving a web build, with throwaway settings.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const API = path.join(ROOT, "apps/api");
export const WEB = path.join(ROOT, "apps/web");

/** A port nothing is listening on right now */
export async function freePort(): Promise<number> {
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
export function run(command: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed:\n${result.stderr || result.stdout}`);
  }
}

/**
 * Runs a Postgres client command (createdb, dropdb) against the Postgres from compose.yaml when
 * `pnpm db:up` started it, or else against one on localhost:5432, as in cloud sessions without Docker
 */
export function postgres([command, ...args]: [string, ...string[]]) {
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
export function apiEnv(port: number, database: string, webRoot: string): NodeJS.ProcessEnv {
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
export async function startApi(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
): Promise<ChildProcess> {
  const api = spawn(command, args, { cwd, env });
  let output = "";
  api.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
  api.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
  const deadline = performance.now() + 30_000;
  while (performance.now() < deadline) {
    if (api.exitCode !== null) throw new Error(`The API stopped:\n${output}`);
    const health = await fetch(`${env.BETTER_AUTH_URL}/api/health`).catch(() => null);
    if (health?.ok) return api;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  api.kill();
  throw new Error(`The API didn't answer within 30s:\n${output}`);
}

/** Stops the API, and waits until it has let go of its database so that can be dropped */
export async function stopApi(api: ChildProcess): Promise<void> {
  if (api.exitCode !== null || api.signalCode !== null) return;
  const exited = new Promise((resolve) => api.once("exit", resolve));
  api.kill("SIGTERM");
  await exited;
}
