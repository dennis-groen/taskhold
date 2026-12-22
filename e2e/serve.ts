// Starts the app for `pnpm test:e2e` (playwright.config.ts) on E2E_PORT, and cleans up when Playwright
// stops it. With Docker running that's the image as it ships (serve-image.sh). Without it, or in
// `pnpm verify`, it's what the image holds: the API's deploy folder, which runs the migrations and then
// serves the web build, on an empty database. Only the Dockerfile itself goes untested; CI covers it.
//
// `pnpm verify` passes builds it has already made in VERIFY_WEB_BUILD and VERIFY_API_DEPLOY.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { ROOT, WEB, apiEnv, postgres, run, startApi, stopApi } from "./local-app.ts";

const port = Number(process.env.E2E_PORT ?? 3100);
const { VERIFY_WEB_BUILD: webBuild, VERIFY_API_DEPLOY: apiDeploy } = process.env;

function dockerIsRunning(): boolean {
  return spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0;
}

/** As the image job does it: the web build, and the API's deploy folder (Dockerfile) */
function build(temp: string): { web: string; api: string } {
  const web = path.join(temp, "web");
  const api = path.join(temp, "api");
  const env = { ...process.env, NODE_ENV: "production" };
  run(path.join(WEB, "node_modules/.bin/vite"), ["build", "--outDir", web], WEB, env);
  run("pnpm", ["--filter", "@taskhold/api", "build"], ROOT);
  run("pnpm", ["--filter", "@taskhold/api", "deploy", "--prod", "--legacy", api], ROOT);
  return { web, api };
}

async function serveBuilds() {
  const temp = mkdtempSync(path.join(tmpdir(), "taskhold-e2e-"));
  const database = `taskhold_e2e_${port}`;
  let api: ChildProcess | undefined;
  const stopped = new Promise<void>((resolve) => {
    process.once("SIGTERM", resolve);
    process.once("SIGINT", resolve);
  });
  try {
    const builds = webBuild && apiDeploy ? { web: webBuild, api: apiDeploy } : build(temp);
    // Left over when a run was killed before it could clean up
    postgres(["dropdb", "--if-exists", "--force", database]);
    postgres(["createdb", database]);
    const env = apiEnv(port, database, builds.web);
    run("node", ["--enable-source-maps", "dist/db/migrate.js"], builds.api, env);
    api = await startApi("node", ["--enable-source-maps", "dist/index.js"], builds.api, env);
    api.stderr?.pipe(process.stderr);
    await stopped;
  } finally {
    if (api) await stopApi(api);
    postgres(["dropdb", "--if-exists", "--force", database]);
    rmSync(temp, { recursive: true, force: true });
  }
}

if (!(webBuild && apiDeploy) && dockerIsRunning()) {
  const image = spawn("./serve-image.sh", { cwd: import.meta.dirname, stdio: "inherit" });
  // Playwright signals the whole process group, so docker run hears it too; this only waits
  process.once("SIGTERM", () => image.kill("SIGTERM"));
  image.once("exit", (code) => (process.exitCode = code ?? 0));
} else {
  await serveBuilds();
}
