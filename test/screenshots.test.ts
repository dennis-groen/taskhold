// Keeps what `pnpm screenshots` captures in step with the app's pages and the README
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { DEFAULT_PATHS } from "../e2e/pages.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const ROUTES = path.join(ROOT, "apps/web/src/routes/_household");
const SCREENSHOTS = path.join(ROOT, "docs/screenshots");

// Git keeps every retake forever, so each stays small; a phone-sized WebP is 70 to 100 KB
const MAX_KB = 150;

/** Routes that aren't in DEFAULT_PATHS, and why */
const NOT_LISTED = new Map([
  ["/$", "the page for addresses that aren't one; the wrong-address scene shows it"],
  ["/dashboard", "only redirects to /lists"],
  ["/lists/$listId", "added as the demo's first list, whose id differs every time"],
]);

/** "household/index.tsx" as "/household" */
const routePath = (file: string) =>
  `/${file.replaceAll("\\", "/").replace(/(\/index)?\.tsx$/, "")}`;

describe("screenshots", () => {
  it("opens every page of the household, so CI checks the focus rings on each", () => {
    const routes = readdirSync(ROUTES, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .map(routePath);
    expect(
      routes.toSorted(),
      "list each page in DEFAULT_PATHS (e2e/pages.ts), or in NOT_LISTED here with the reason",
    ).toEqual([...DEFAULT_PATHS, ...NOT_LISTED.keys()].toSorted());
  });

  it("keeps docs/screenshots to the images the README shows", () => {
    const shown = [
      ...readFileSync(path.join(ROOT, "README.md"), "utf8").matchAll(
        /src="docs\/screenshots\/([^"]+)"/g,
      ),
    ].map(([, file]) => file);
    expect(shown.length).toBeGreaterThan(0);
    expect(readdirSync(SCREENSHOTS).toSorted()).toEqual([...new Set(shown)].toSorted());
  });

  it(`keeps each README screenshot under ${MAX_KB} KB`, () => {
    const tooBig = readdirSync(SCREENSHOTS)
      .map((file) => ({ file, kb: statSync(path.join(SCREENSHOTS, file)).size / 1024 }))
      .filter(({ kb }) => kb > MAX_KB)
      .map(({ file, kb }) => `${file}: ${Math.round(kb)} KB`);
    expect(tooBig, "retake them with pnpm screenshots --readme, which compresses them").toEqual([]);
  });
});
