// `pnpm verify`: everything `pnpm check` and the web, API, browser and e2e tests run, side by side and
// without Docker. Each app is built once and shared by the bundle tests and the e2e test. Prints a line
// per step, and the whole output of any that fail. A pass counts as `pnpm check` for the push guard.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";

import { recordPass, repoRoot, workingTree } from "./check-stamp.mjs";

const ROOT = repoRoot(import.meta.dirname);
const STAMP_STEP = "node scripts/check-stamp.mjs";
const INVARIANTS = "pnpm test:invariants";

const temp = mkdtempSync(path.join(tmpdir(), "taskhold-verify-"));
const web = path.join(temp, "web");
const api = path.join(temp, "api");
const env = {
  ...process.env,
  VERIFY_WEB_BUILD: web,
  VERIFY_API_DEPLOY: api,
  E2E_PORT: String(await freePort()),
  // The steps keep every core busy, so these save time by doing less work, not by checking less:
  // - compiled code shared between Node processes, and kept for the next run
  // - tsc and oxlint's type-aware rules (Go programs) on one core each, with fewer garbage
  //   collections: their parallel checkers repeat each other's work, twice the CPU for lint
  NODE_COMPILE_CACHE: path.join(ROOT, ".data", "compile-cache"),
  GOMAXPROCS: "1",
  GOGC: "400",
};
// The e2e test runs the builds made here, never an app that happens to be running
delete env.E2E_BASE_URL;

// More at once only makes each slower, and the ones that others wait for finish last
const AT_ONCE = Math.max(2, availableParallelism() - 1);

/**
 * In order of importance: a free place goes to the first step that's ready, so the builds, which others
 * wait for, and the slowest tests start before the rest. `needs` names the steps a step waits for.
 */
const steps = [
  {
    name: "build web",
    run: `pnpm --filter @taskhold/web exec vite build --logLevel warn --outDir "${web}"`,
    env: { NODE_ENV: "production" },
  },
  {
    name: "build api",
    run: `pnpm --filter @taskhold/api build && pnpm --filter @taskhold/api deploy --prod --legacy "${api}"`,
  },
  { name: "test:api", run: "pnpm --filter @taskhold/api test:ci" },
  // No trace: recording costs CPU the other steps need. `pnpm test:e2e` keeps one of a failure.
  { name: "test:e2e", run: "pnpm test:e2e --trace off", needs: ["build web", "build api"] },
  ...checkSteps(),
  { name: "test:web", run: "pnpm --filter @taskhold/web test:ci" },
  { name: "test:browser", run: "pnpm --filter @taskhold/web test:browser:ci" },
];

/** What `pnpm check` runs, read from its script, so a step added there runs here too */
function checkSteps() {
  const { scripts } = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const commands = scripts.check.split(" && ");
  if (commands.pop() !== STAMP_STEP || !commands.includes(INVARIANTS)) {
    throw new Error(`pnpm check must run "${INVARIANTS}" and end with "${STAMP_STEP}"`);
  }
  return commands.map((command) => ({
    name: command.replace(/^pnpm /, "").split(" ")[0],
    run: command,
    ...(command === INVARIANTS && { needs: ["build web", "build api"] }),
  }));
}

/** A port nothing is listening on right now */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const running = new Set();

/** Runs a step in a process group of its own, so stopping it stops what it started */
function start(step) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn("bash", ["-c", step.run], {
      cwd: ROOT,
      env: { ...env, ...step.env },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    });
    running.add(child);
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.once("close", (code) => {
      running.delete(child);
      resolve({ passed: code === 0, output, seconds: (performance.now() - started) / 1000 });
    });
  });
}

/** "573 passed" from Vitest's or Playwright's summary, for the step's line */
function testCount(output) {
  const plain = stripVTControlCharacters(output);
  return (
    /^\s*Tests\s+(.+?)(?: \(\d+\))?$/m.exec(plain)?.[1] ??
    /^\s*(\d+ passed)\b/m.exec(plain)?.[1] ??
    ""
  );
}

/** Runs every step whose needs passed, even after another fails. Returns the names of those that didn't pass. */
async function runAll() {
  const passed = new Map();
  const waiting = [...steps];
  const underWay = new Set();
  while (waiting.length > 0 || underWay.size > 0) {
    if (cancelled) {
      await Promise.all(underWay);
      return [];
    }
    const next = waiting.findIndex((step) => (step.needs ?? []).every((name) => passed.has(name)));
    if (next === -1 || underWay.size >= AT_ONCE) {
      await Promise.race(underWay);
      continue;
    }
    const [step] = waiting.splice(next, 1);
    const missing = (step.needs ?? []).filter((name) => !passed.get(name));
    if (missing.length > 0) {
      console.log(`skip  ${step.name} (${missing.join(" and ")} failed)`);
      passed.set(step.name, false);
      continue;
    }
    const run = start(step).then((result) => {
      if (!cancelled) report(step, result);
      passed.set(step.name, result.passed);
      underWay.delete(run);
    });
    underWay.add(run);
  }
  return steps.map((step) => step.name).filter((name) => !passed.get(name));
}

function report(step, { passed, output, seconds }) {
  const time = `${seconds.toFixed(1).padStart(5)}s`;
  console.log(
    `${passed ? "ok  " : "FAIL"}  ${step.name.padEnd(16)} ${time}  ${testCount(output)}`.trimEnd(),
  );
  if (!passed) console.log(`\n$ ${step.run}\n${output}`);
}

function signalSteps(name) {
  for (const child of running) process.kill(-child.pid, name);
}

// Stops every step on Ctrl-C. SIGINT, because Playwright only stops its server (and with it the e2e
// database) on that one; what hasn't stopped after ten seconds is killed.
let cancelled = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (cancelled) return;
    cancelled = true;
    signalSteps("SIGINT");
    setTimeout(() => signalSteps("SIGKILL"), 10_000).unref();
  });
}

const started = performance.now();
const tree = workingTree(ROOT);
const failed = await runAll();
rmSync(temp, { recursive: true, force: true });
const total = `${((performance.now() - started) / 1000).toFixed(1)}s`;

if (cancelled) {
  console.log(`\nCancelled after ${total}`);
  process.exitCode = 1;
} else if (failed.length > 0) {
  console.log(`\nFailed in ${total}: ${failed.join(", ")}`);
  process.exitCode = 1;
} else if (workingTree(ROOT) !== tree) {
  console.log(`\nEvery step passed in ${total}, but files changed meanwhile. Run it again.`);
  process.exitCode = 1;
} else {
  recordPass(ROOT, tree);
  console.log(`\nAll ${steps.length} steps passed in ${total}`);
}
