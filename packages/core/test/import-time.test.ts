import { readdirSync } from "node:fs";
import path from "node:path";

import { expect, it, vi } from "vitest";

const SRC = path.resolve(import.meta.dirname, "../src");
const modules = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
  (file) => file.endsWith(".ts") && !/\.(?:test|d)\.ts$/.test(file),
);

it("finds the shared modules", () => expect(modules.length).toBeGreaterThan(100));

it("loads every module before the app has installed its platform", async () => {
  vi.resetModules();
  const { platform } = await import("../src/lib/platform.ts");
  expect(platform).toThrow("Call installPlatform() first");

  const failures: string[] = [];
  for (const file of modules) {
    await import(path.join(SRC, file)).catch((error: unknown) => {
      failures.push(`${file}: ${String(error)}`);
    });
  }

  expect(failures, "ask platform() inside a function, never while a module loads").toEqual([]);
});
