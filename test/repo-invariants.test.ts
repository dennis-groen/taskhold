// Repository invariants that oxlint and TypeScript can't express on their own:
// keeps cross-package wiring, .oxlintrc.json regexes, table exports and feature layout in sync.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");

type RestrictedImportPattern = {
  regex?: string;
  allowTypeImports?: boolean;
};

type OxlintOverride = {
  files?: string[];
  rules?: Record<string, unknown>;
};

type OxlintConfig = {
  overrides?: OxlintOverride[];
};

function readText(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

/** Strips `//` line comments from JSONC while keeping string literals intact */
function parseJsonc(source: string): unknown {
  const withoutComments = source.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*/g, (match) =>
    match.startsWith("//") ? "" : match,
  );
  return JSON.parse(withoutComments);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function restrictedImportPatterns(override: OxlintOverride): RestrictedImportPattern[] {
  const rule = override.rules?.["no-restricted-imports"];
  if (!Array.isArray(rule) || !isRecord(rule[1]) || !Array.isArray(rule[1].patterns)) return [];
  return rule[1].patterns.filter(isRecord).map((pattern) => ({
    regex: typeof pattern.regex === "string" ? pattern.regex : undefined,
    allowTypeImports:
      typeof pattern.allowTypeImports === "boolean" ? pattern.allowTypeImports : undefined,
  }));
}

/** Each no-restricted-imports entry as one comparable string: `regex:…`, `group:…` or `path:…` */
function restrictionKeys(override: OxlintOverride): string[] {
  const rule = override.rules?.["no-restricted-imports"];
  if (!Array.isArray(rule) || !isRecord(rule[1])) return [];
  const { patterns, paths } = rule[1];
  const keys: string[] = [];
  for (const pattern of Array.isArray(patterns) ? patterns.filter(isRecord) : []) {
    if (typeof pattern.regex === "string") keys.push(`regex:${pattern.regex}`);
    if (Array.isArray(pattern.group)) keys.push(`group:${pattern.group.join(",")}`);
  }
  for (const entry of Array.isArray(paths) ? paths.filter(isRecord) : []) {
    if (typeof entry.name === "string") keys.push(`path:${entry.name}`);
  }
  return keys;
}

function overrideFor(files: string[]): OxlintOverride {
  const found = oxlint.overrides?.find(
    (override) => JSON.stringify(override.files) === JSON.stringify(files),
  );
  if (!found) throw new Error(`no override in .oxlintrc.json for ${JSON.stringify(files)}`);
  return found;
}

/** The broad override's restrictions the narrow one leaves out, apart from `except` */
function missing(narrow: OxlintOverride, broad: OxlintOverride, except: string[] = []): string[] {
  const have = new Set(restrictionKeys(narrow));
  return restrictionKeys(broad)
    .filter((key) => !have.has(key) && !except.includes(key))
    .map((key) => `${JSON.stringify(narrow.files)} lacks ${key}`);
}

function listFiles(relDir: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(path.relative(ROOT, full).replaceAll("\\", "/"));
    }
  };
  walk(path.join(ROOT, relDir));
  return out.toSorted();
}

function collectRegexStrings(
  value: unknown,
  trail: string[] = [],
): { where: string; pattern: string }[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => collectRegexStrings(item, [...trail, `[${index}]`]));
  }
  if (isRecord(value)) {
    const out: { where: string; pattern: string }[] = [];
    for (const [key, nested] of Object.entries(value)) {
      if (key === "regex" && typeof nested === "string") {
        out.push({ where: trail.join("."), pattern: nested });
      } else {
        out.push(...collectRegexStrings(nested, [...trail, key]));
      }
    }
    return out;
  }
  return [];
}

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- .oxlintrc.json schema
const oxlint = parseJsonc(readText(".oxlintrc.json")) as OxlintConfig;

describe("repository invariants", () => {
  it("keeps every regex in .oxlintrc.json valid for oxlint's Rust regex engine", () => {
    const regexes = collectRegexStrings(oxlint);
    expect(regexes.length).toBeGreaterThan(0);

    for (const { where, pattern } of regexes) {
      expect(() => new RegExp(pattern), `${where}: invalid regex ${pattern}`).not.toThrow();
      // Rust's `regex` crate (used by oxlint) does not support look-around or backreferences, and
      // oxlint silently ignores patterns it cannot compile
      expect(
        pattern,
        `${where}: look-around is unsupported in oxlint regexes (${pattern})`,
      ).not.toMatch(/\(\?[=!<]/);
      expect(
        pattern,
        `${where}: numeric backreferences are unsupported in oxlint regexes (${pattern})`,
      ).not.toMatch(/(^|[^\\])\\[1-9]/);
    }
  });

  it("lists every shared @taskhold/api export (except ./client) in .oxlintrc.json's types-only override", () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- package.json exports map
    const pkg = JSON.parse(readText("apps/api/package.json")) as {
      exports: Record<string, string>;
    };
    const sharedFiles = Object.entries(pkg.exports)
      .filter(([key]) => key !== "./client")
      .map(([, target]) => `apps/api/${target.replace(/^\.\//, "")}`)
      .toSorted();

    const typesOnlyOverride = oxlint.overrides?.find((override) =>
      restrictedImportPatterns(override).some(
        (pattern) => pattern.regex === ".*" && pattern.allowTypeImports === true,
      ),
    );

    expect(typesOnlyOverride?.files?.toSorted()).toEqual(sharedFiles);
  });

  // A later override replaces no-restricted-imports instead of adding to it, so each narrower
  // override repeats the broader one's entries. One left out turns that rule off for those files.
  it("repeats the broader no-restricted-imports entries in each narrower .oxlintrc.json override", () => {
    const icons = "regex:^@phosphor-icons/";
    const toasts = "regex:^sonner$";
    const web = overrideFor(["apps/web/src/**"]);
    // The modules that wrap the icon library and the toast library
    const exceptions: Record<string, string[]> = {
      '["apps/web/src/components/ui/**","apps/web/src/components/icons.ts"]': [icons, toasts],
      '["apps/web/src/lib/feedback.ts"]': [toasts],
    };
    const webOverrides = (oxlint.overrides ?? []).filter(
      (override) =>
        override !== web &&
        override.files?.every((file) => file.startsWith("apps/web/src/")) &&
        restrictionKeys(override).length > 0 &&
        // A catch-all already restricts every import
        !restrictionKeys(override).includes("regex:.*"),
    );

    const gaps = [
      ...webOverrides.flatMap((override) =>
        missing(override, web, exceptions[JSON.stringify(override.files)]),
      ),
      ...missing(
        overrideFor([
          "apps/web/src/features/shopping/components/*.tsx",
          "apps/web/src/features/chores/components/*.tsx",
          "apps/web/src/features/todos/components/*.tsx",
          "apps/web/src/features/house-info/components/*.tsx",
        ]),
        overrideFor(["apps/web/src/features/*/components/*.tsx"]),
      ),
      ...missing(
        overrideFor([
          "apps/api/src/features/chores/chores.service.ts",
          "apps/api/src/features/house-info/house-info.service.ts",
          "apps/api/src/features/shopping/shopping.service.ts",
        ]),
        overrideFor(["apps/api/src/features/**/*.service.ts"]),
      ),
    ];
    expect([...new Set(gaps)]).toEqual([]);
  });

  it("re-exports every API feature's *.table.ts from apps/api/src/db/schema.ts", () => {
    const tableFiles = listFiles("apps/api/src/features").filter((file) =>
      file.endsWith(".table.ts"),
    );
    const schemaSource = readText("apps/api/src/db/schema.ts");
    const exportedPaths = [...schemaSource.matchAll(/export \* from "([^"]+)";/g)]
      .map((match) => path.posix.normalize(path.posix.join("apps/api/src/db", match[1] ?? "")))
      .toSorted();

    expect(exportedPaths).toEqual(tableFiles);
  });

  it("mounts every API feature's *.routes.ts in apps/api/src/app.ts", () => {
    const routeFiles = listFiles("apps/api/src/features").filter((file) =>
      file.endsWith(".routes.ts"),
    );
    const appSource = readText("apps/api/src/app.ts");
    const importedRoutes = [...appSource.matchAll(/from "(\.\/features\/[^"]+\.routes\.ts)";/g)]
      .map((match) => path.posix.normalize(path.posix.join("apps/api/src", match[1] ?? "")))
      .toSorted();

    expect(importedRoutes).toEqual(routeFiles);
  });

  it("covers every AREA from offline-changes.ts in .oxlintrc.json's area-components override", () => {
    const offlineChanges = readText("apps/web/src/lib/offline-changes.ts");
    const match = offlineChanges.match(/export const AREAS = \[([^\]]+)\]/);
    expect(match).not.toBeNull();
    const areas = [...(match?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? "");
    expect(areas.length).toBeGreaterThan(0);

    const expectedGlobs = areas
      .map((area) => `apps/web/src/features/${area}/components/*.tsx`)
      .toSorted();

    const areaOverride = oxlint.overrides?.find((override) =>
      restrictedImportPatterns(override).some((pattern) => pattern.regex?.includes("\\.api")),
    );

    expect(areaOverride?.files?.toSorted()).toEqual(expectedGlobs);
  });

  it("keeps web features flat: .ts at feature root, .tsx directly in components/, no other subfolders", () => {
    const featuresRoot = path.join(ROOT, "apps/web/src/features");
    const violations: string[] = [];

    for (const feature of readdirSync(featuresRoot, { withFileTypes: true })) {
      if (!feature.isDirectory()) {
        violations.push(`apps/web/src/features/${feature.name}: expected a feature folder`);
        continue;
      }
      const featureDir = path.join(featuresRoot, feature.name);
      for (const entry of readdirSync(featureDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (entry.name !== "components") {
            violations.push(
              `apps/web/src/features/${feature.name}/${entry.name}: only components/ may nest inside a feature`,
            );
            continue;
          }
          const componentsDir = path.join(featureDir, "components");
          for (const item of readdirSync(componentsDir, { withFileTypes: true })) {
            if (item.isDirectory()) {
              violations.push(
                `apps/web/src/features/${feature.name}/components/${item.name}: do not nest folders inside components/`,
              );
            } else if (!item.name.endsWith(".tsx")) {
              violations.push(
                `apps/web/src/features/${feature.name}/components/${item.name}: only .tsx files belong in components/`,
              );
            }
          }
        } else if (!entry.name.endsWith(".ts")) {
          violations.push(
            `apps/web/src/features/${feature.name}/${entry.name}: only .ts files sit at a feature's root`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("names each web component file after what it exports", () => {
    const components = listFiles("apps/web/src").filter(
      (file) =>
        file.endsWith(".tsx") &&
        !file.startsWith("apps/web/src/components/ui/") &&
        !file.startsWith("apps/web/src/routes/") &&
        file !== "apps/web/src/main.tsx" &&
        !file.endsWith(".test.tsx"),
    );
    expect(components.length).toBeGreaterThan(0);

    const unnamed = components.filter((file) => {
      const name = path.basename(file, ".tsx");
      const exported = [
        ...readText(file).matchAll(/^export (?:function|const) ([A-Za-z0-9_]+)/gm),
      ].map((match) => match[1] ?? "");
      // Sheet.tsx may export its parts (SheetContent, SheetHeader) instead of a Sheet
      return !exported.some((exportName) => exportName.startsWith(name));
    });

    expect(
      unnamed,
      "export a component named after the file (ChoreRow.tsx exports ChoreRow), or rename the file",
    ).toEqual([]);
  });

  it("has no index barrels or utils, helpers or common modules", () => {
    const files = [
      ...listFiles("apps/api/src"),
      ...listFiles("apps/web/src"),
      ...listFiles("test"),
      ...listFiles("e2e").filter((file) => !file.startsWith("e2e/test-results/")),
    ];
    const barrels = files.filter(
      (file) =>
        /\/index\.tsx?$/.test(file) &&
        // TanStack file routes, and the API's entry point
        !file.startsWith("apps/web/src/routes/") &&
        file !== "apps/api/src/index.ts",
    );
    const grabBags = files.filter((file) =>
      /(^|[.-])(utils?|helpers?|common)([.-]|$)/i.test(path.basename(file)),
    );

    expect(
      { barrels, grabBags },
      "import from the module itself, and name a module by what it does",
    ).toEqual({ barrels: [], grabBags: [] });
  });

  it("starts every web feature's query keys with the feature's name, through its key factory", () => {
    const queryFiles = listFiles("apps/web/src/features").filter((file) =>
      file.endsWith(".queries.ts"),
    );
    expect(queryFiles.length).toBeGreaterThan(0);

    const problems = queryFiles.flatMap((file) => {
      const feature = file.split("/")[4] ?? "";
      const factory = readText(file).match(/export const (\w+Keys) = \{\n([\s\S]*?)\n\};/);
      if (!factory) return [`${file}: no exported *Keys = { … } factory`];
      const [, name, body = ""] = factory;
      const entries = body.split("\n").filter((line) => /^ {2}\w+:/.test(line));
      return entries.flatMap((line) => {
        if (line.startsWith("  all:")) {
          return line.includes(`["${feature}"]`) ? [] : [`${file}: all must be ["${feature}"]`];
        }
        return line.includes(`[...${name}.all,`)
          ? []
          : [`${file}: key doesn't start with ...${name}.all: ${line.trim()}`];
      });
    });
    const literalKeys = listFiles("apps/web/src/features")
      .filter((file) => !file.includes(".test.") && /queryKey: \[\s*"/.test(readText(file)))
      .map((file) => `${file}: build query keys with the feature's key factory`);

    expect([...problems, ...literalKeys]).toEqual([]);
  });

  it("keeps the Dockerfile's Node images on the version in .node-version", () => {
    const nodeVersion = readText(".node-version").trim();
    const images = [
      ...readText("Dockerfile").matchAll(/^FROM node:(\S+?)-alpine@sha256:[0-9a-f]{64}/gm),
    ];
    // The build stage and the runtime stage
    expect(images).toHaveLength(2);
    for (const [line, version] of images) {
      expect(version, `Dockerfile "${line}" doesn't match .node-version`).toBe(nodeVersion);
    }
  });

  it("keeps offline change max age in sync between API client-today.ts and web offline-cache.ts", () => {
    const apiSource = readText("apps/api/src/features/chores/client-today.ts");
    const webSource = readText("apps/web/src/lib/offline-cache.ts");

    const apiDays = Number(apiSource.match(/const DAYS_A_CHANGE_CAN_WAIT = (\d+);/)?.[1]);
    const webDays = Number(
      webSource.match(/const MAX_AGE = Temporal\.Duration\.from\(\{\s*days:\s*(\d+)\s*\}\);/)?.[1],
    );

    expect(apiDays).toBeGreaterThan(0);
    expect(apiDays).toBe(webDays);
  });

  it("bumps the offline cache VERSION when a change key goes away", () => {
    const version = readText("apps/web/src/lib/offline-cache.ts").match(
      /const VERSION = "([^"]+)";/,
    )?.[1];
    const keys = listFiles("apps/web/src/features")
      .filter((file) => file.endsWith(".changes.ts"))
      .flatMap((file) =>
        [...readText(file).matchAll(/defineChange\(\s*"([^"]+)",\s*"([^"]+)"/g)].map(
          ([, area, name]) => `${area}/${name}`,
        ),
      )
      .toSorted();

    const bumped = version !== OFFLINE_CHANGE_KEYS.version;

    expect(version).toBeDefined();
    expect(
      {
        added: keys.filter((key) => !OFFLINE_CHANGE_KEYS.keys.includes(key)),
        gone: bumped ? [] : OFFLINE_CHANGE_KEYS.keys.filter((key) => !keys.includes(key)),
      },
      "added: list them in OFFLINE_CHANGE_KEYS. gone: changes waiting on phones under these keys " +
        "can't replay, so bump VERSION in apps/web/src/lib/offline-cache.ts, then set " +
        "OFFLINE_CHANGE_KEYS to the new version and keys",
    ).toEqual({ added: [], gone: [] });
  });
});

// Every defineChange key under the offline cache's current VERSION. A queued change is saved by
// its key, so a key may only go away together with a VERSION bump (see CODING_STANDARDS.md).
const OFFLINE_CHANGE_KEYS = {
  version: "2",
  keys: [
    "chores/add",
    "chores/clear-done",
    "chores/complete",
    "chores/due-date",
    "chores/edit",
    "chores/put-off",
    "chores/remove",
    "chores/skip",
    "chores/undo",
    "house-info/add",
    "house-info/edit",
    "house-info/leave-as-is",
    "house-info/remove",
    "house-info/restore",
    "shopping/add",
    "shopping/clear-checked",
    "shopping/create-list",
    "shopping/delete-list",
    "shopping/edit",
    "shopping/forget-history",
    "shopping/remove",
    "shopping/rename-list",
    "shopping/restore",
    "shopping/toggle",
    "todos/add",
    "todos/clear-done",
    "todos/edit",
    "todos/move-to-chores",
    "todos/remove",
    "todos/restore",
    "todos/update",
  ],
};
