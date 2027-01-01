import { run } from "jest";

const VITEST_ONLY = new Set(["--since-last-run"]);

process.env.NODE_ENV ??= "test";
await run(["--passWithNoTests", ...process.argv.slice(2).filter((arg) => !VITEST_ONLY.has(arg))]);
