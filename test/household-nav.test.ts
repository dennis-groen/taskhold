// The household nav is listed again outside the app: as the installed app's shortcuts, and as the
// pages `pnpm screenshots` captures. These keep both in step with NAV in HouseholdShell.tsx.
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");

function readText(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

/** NAV in HouseholdShell.tsx: each entry's url and its label's message key */
const navItems = () => [
  ...readText("apps/web/src/components/layout/HouseholdShell.tsx").matchAll(
    /\{\s*to: "([^"]+)",\s*label: m\.(\w+)\(\)/g,
  ),
];

describe("household nav", () => {
  it("offers the same areas as manifest shortcuts as the household nav", () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- manifest.webmanifest schema
    const manifest = JSON.parse(readText("apps/web/public/manifest.webmanifest")) as {
      shortcuts?: { name: string; url: string }[];
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- messages/en.json holds the labels
    const messages = JSON.parse(readText("apps/web/messages/en.json")) as Record<string, unknown>;
    const nav = navItems().map(([, url, key]) => ({ name: messages[key ?? ""], url }));

    expect(nav.length, "NAV entries not found in HouseholdShell.tsx").toBeGreaterThan(0);
    expect(
      manifest.shortcuts?.map(({ name, url }) => ({ name, url })),
      "manifest.webmanifest's shortcuts should match NAV in HouseholdShell.tsx, in order",
    ).toEqual(nav);
  });

  it("includes every household nav area in e2e/screenshots.ts's DEFAULT_PATHS", () => {
    const navPaths = navItems().map(([, url]) => url ?? "");
    const screenshotsSource = readText("e2e/screenshots.ts");
    const block = screenshotsSource.match(/const DEFAULT_PATHS = \[([^\]]+)\]/);
    expect(block, "DEFAULT_PATHS not found in e2e/screenshots.ts").not.toBeNull();
    const screenshotPaths = new Set(
      [...(block?.[1] ?? "").matchAll(/"([^"]+)"/g)].map(([, p]) => p ?? ""),
    );

    const missingPaths = navPaths.filter((p) => !screenshotPaths.has(p));
    expect(
      missingPaths,
      "add each household nav route to DEFAULT_PATHS in e2e/screenshots.ts",
    ).toEqual([]);
  });
});
