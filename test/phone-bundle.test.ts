import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MOBILE = path.resolve(import.meta.dirname, "../apps/mobile");
const MAX_MB = 4.5;

let out = "";

beforeAll(() => {
  out = mkdtempSync(path.join(tmpdir(), "taskhold-phone-bundle-"));
  const run = spawnSync(
    path.join(MOBILE, "node_modules/.bin/expo"),
    ["export", "--platform", "android", "--output-dir", out],
    {
      cwd: MOBILE,
      encoding: "utf8",
      env: {
        ...process.env,
        CI: "1",
        EXPO_NO_TELEMETRY: "1",
        EXPO_OFFLINE: "1",
        NODE_ENV: "production",
      },
    },
  );
  if (run.status !== 0)
    throw new Error(`the Android app doesn't bundle:\n${run.stdout}${run.stderr}`);
}, 120_000);

afterAll(() => {
  if (out) rmSync(out, { recursive: true, force: true });
});

describe("the Android app's bundle", () => {
  it(`compiles for the phone's engine, under ${MAX_MB} MB`, () => {
    const bundles = readdirSync(out, { recursive: true, encoding: "utf8" }).filter((file) =>
      file.endsWith(".hbc"),
    );
    expect(bundles).toHaveLength(1);
    const megabytes = statSync(path.join(out, bundles[0] ?? "")).size / 1_000_000;
    expect(megabytes, "import less, or a lighter package").toBeLessThan(MAX_MB);
  });
});
