import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import offlineChangeKeys from "./offline-change-keys.json" with { type: "json" };

const ROOT = path.resolve(import.meta.dirname, "..");

type RestrictedImportPattern = {
  regex?: string;
  group?: string[];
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

const parseConfig: (text: string) => OxlintConfig = JSON.parse;
const parsePackage: (text: string) => { exports: Record<string, string> } = JSON.parse;

function parseJsonc(source: string): OxlintConfig {
  const withoutComments = source.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*/g, (match) =>
    match.startsWith("//") ? "" : match,
  );
  return parseConfig(withoutComments);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function restrictedImportPatterns(override: OxlintOverride): RestrictedImportPattern[] {
  const rule = override.rules?.["no-restricted-imports"];
  if (!Array.isArray(rule) || !isRecord(rule[1]) || !Array.isArray(rule[1].patterns)) return [];
  return rule[1].patterns.filter(isRecord).map((pattern) => ({
    regex: typeof pattern.regex === "string" ? pattern.regex : undefined,
    group: Array.isArray(pattern.group) ? pattern.group.map(String) : undefined,
    allowTypeImports:
      typeof pattern.allowTypeImports === "boolean" ? pattern.allowTypeImports : undefined,
  }));
}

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

function overrideWith(
  label: string,
  predicate: (override: OxlintOverride) => boolean,
): OxlintOverride {
  const found = oxlint.overrides?.find(predicate);
  if (!found) throw new Error(`no override in .oxlintrc.json for ${label}`);
  return found;
}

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

const oxlint = parseJsonc(readText(".oxlintrc.json"));

describe("repository invariants", () => {
  it("keeps every regex in .oxlintrc.json valid for oxlint's Rust regex engine", () => {
    const regexes = collectRegexStrings(oxlint);
    expect(regexes.length).toBeGreaterThan(0);

    for (const { where, pattern } of regexes) {
      expect(() => new RegExp(pattern), `${where}: invalid regex ${pattern}`).not.toThrow();
      // https://docs.rs/regex/latest/regex/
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
    const pkg = parsePackage(readText("apps/api/package.json"));
    const sharedFiles = Object.entries(pkg.exports)
      .filter(([key]) => key !== "./client")
      .map(([, target]) => `apps/api/${target.replace(/^\.\//, "")}`)
      .toSorted();

    const typesOnlyOverride = oxlint.overrides?.find((override) =>
      restrictedImportPatterns(override).some(
        (pattern) => pattern.regex === ".*" && pattern.allowTypeImports === true,
      ),
    );
    const moves = [
      "apps/api/src/features/chores/chore-moves.ts",
      "apps/api/src/features/todos/todo-moves.ts",
    ];
    for (const file of moves) {
      const movesOverride = oxlint.overrides?.find((override) => override.files?.includes(file));
      expect(restrictedImportPatterns(movesOverride ?? {}), file).toEqual([
        { group: ["*", "!../chores/chore-schedule.ts"], allowTypeImports: true },
      ]);
    }

    expect([...(typesOnlyOverride?.files ?? []), ...moves].toSorted()).toEqual(sharedFiles);
  });

  it("repeats the broader no-restricted-imports entries in each narrower .oxlintrc.json override", () => {
    const icons = "regex:^@phosphor-icons/";
    const toasts = "regex:^sonner$";
    const web = overrideFor(["apps/web/src/**"]);
    const exceptions: Record<string, string[]> = {
      '["apps/web/src/components/ui/**","apps/web/src/components/icons.ts"]': [icons, toasts],
      '["apps/web/src/lib/toasts.ts"]': [toasts],
    };
    const webOverrides = (oxlint.overrides ?? []).filter(
      (override) =>
        override !== web &&
        override.files?.every((file) => file.startsWith("apps/web/src/")) &&
        restrictionKeys(override).length > 0 &&
        !restrictionKeys(override).includes("regex:.*"),
    );

    const areaComponents = overrideWith(
      "area components",
      (override) =>
        Boolean(override.files?.every((file) => file.endsWith("/components/*.tsx"))) &&
        restrictedImportPatterns(override).some((pattern) => pattern.regex?.includes("\\.api")),
    );
    const dockComponents = overrideFor(["apps/web/src/features/*/components/*Dock.tsx"]);
    const householdServices = overrideWith("householdWrites services", (override) =>
      restrictedImportPatterns(override).some((pattern) =>
        pattern.regex?.includes("/live/live-changes"),
      ),
    );

    const gaps = [
      ...webOverrides.flatMap((override) =>
        missing(override, web, exceptions[JSON.stringify(override.files)]),
      ),
      ...missing(areaComponents, overrideFor(["apps/web/src/features/*/components/*.tsx"])),
      ...missing(dockComponents, areaComponents),
      ...missing(householdServices, overrideFor(["apps/api/src/features/**/*.service.ts"])),
    ];
    expect([...new Set(gaps)]).toEqual([]);
  });

  it("covers every householdWrites topic in .oxlintrc.json's household-service override", () => {
    const source = readText("apps/api/src/features/households/households.service.ts");
    const match = source.match(/export function householdWrites\(\s*topic: ([^,)]+)/);
    expect(match, "householdWrites signature not found in households.service.ts").not.toBeNull();
    const topics = [...(match?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? "");
    expect(topics.length).toBeGreaterThan(0);

    const expectedFiles = topics
      .map((topic) => `apps/api/src/features/${topic}/${topic}.service.ts`)
      .toSorted();

    const householdServices = overrideWith("householdWrites services", (override) =>
      restrictedImportPatterns(override).some((pattern) =>
        pattern.regex?.includes("/live/live-changes"),
      ),
    );

    expect(
      householdServices.files?.toSorted(),
      "every feature using householdWrites must be in .oxlintrc.json's household-service override",
    ).toEqual(expectedFiles);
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

  it("covers every AREA from offline-changes.ts in .oxlintrc.json's area-components override", () => {
    const offlineChanges = readText("packages/core/src/lib/offline-changes.ts");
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
      ...listFiles("packages/core/src"),
      ...listFiles("packages/core/test"),
      ...listFiles("test"),
      ...listFiles("e2e").filter((file) => !file.startsWith("e2e/test-results/")),
    ];
    const barrels = files.filter(
      (file) =>
        /\/index\.tsx?$/.test(file) &&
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

  it("starts every feature's query keys with the feature's name, through its key factory", () => {
    const queryFiles = listFiles("packages/core/src/features").filter((file) =>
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
    const literalKeys = listFiles("packages/core/src/features")
      .filter((file) => !file.includes(".test.") && /queryKey: \[\s*"/.test(readText(file)))
      .map((file) => `${file}: build query keys with the feature's key factory`);

    expect([...problems, ...literalKeys]).toEqual([]);
  });

  it("keeps the Dockerfile's Node images on the version in .node-version", () => {
    const nodeVersion = readText(".node-version").trim();
    const images = [
      ...readText("Dockerfile").matchAll(/^FROM node:(\S+?)-alpine@sha256:[0-9a-f]{64}/gm),
    ];
    expect(images).toHaveLength(2);
    for (const [line, version] of images) {
      expect(version, `Dockerfile "${line}" doesn't match .node-version`).toBe(nodeVersion);
    }
  });

  it("keeps offline change max age in sync between API client-today.ts and core offline-cache.ts", () => {
    const apiSource = readText("apps/api/src/lib/client-today.ts");
    const webSource = readText("packages/core/src/lib/offline-cache.ts");

    const apiDays = Number(apiSource.match(/const DAYS_A_CHANGE_CAN_WAIT = (\d+);/)?.[1]);
    const webDays = Number(
      webSource.match(/const MAX_AGE = Temporal\.Duration\.from\(\{\s*days:\s*(\d+)\s*\}\);/)?.[1],
    );

    expect(apiDays).toBeGreaterThan(0);
    expect(apiDays).toBe(webDays);
  });

  it("bumps the offline cache VERSION when a change key goes away", () => {
    const version = readText("packages/core/src/lib/offline-cache.ts").match(
      /const VERSION = "([^"]+)";/,
    )?.[1];
    const keys = listFiles("packages/core/src/features")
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
      "added: list them in test/offline-change-keys.json. gone: changes waiting on phones under these keys " +
        "can't replay, so bump VERSION in packages/core/src/lib/offline-cache.ts, then set " +
        "test/offline-change-keys.json to the new version and keys",
    ).toEqual({ added: [], gone: [] });
  });

  it("keeps lint/frontend-state-allowlist.json valid, sorted, and free of stale entries", () => {
    const parsed: unknown = JSON.parse(readText("lint/frontend-state-allowlist.json"));
    expect(Array.isArray(parsed)).toBe(true);
    const entries = Array.isArray(parsed) ? parsed : [];

    const stateOverride = overrideWith("local/frontend-state", (override) =>
      Array.isArray(override.rules?.["local/frontend-state"]),
    );
    const rule = stateOverride.rules?.["local/frontend-state"];
    const ruleOpts = Array.isArray(rule) && isRecord(rule[1]) ? rule[1] : {};
    const defaults = {
      maxUseState: typeof ruleOpts.maxUseState === "number" ? ruleOpts.maxUseState : 4,
      maxStatefulEffects:
        typeof ruleOpts.maxStatefulEffects === "number" ? ruleOpts.maxStatefulEffects : 1,
      maxCarried: typeof ruleOpts.maxCarried === "number" ? ruleOpts.maxCarried : 1,
      maxModuleState: 0,
    };

    const seen = new Set<string>();
    const files: string[] = [];
    const problems = entries.flatMap((entry) =>
      frontendStateEntryProblems(entry, defaults, seen, files),
    );
    if (files.join("\n") !== files.toSorted().join("\n")) {
      problems.push("entries must be sorted alphabetically by file");
    }

    expect(
      problems,
      "keep lint/frontend-state-allowlist.json shrink-only and matching existing files",
    ).toEqual([]);
  });

  it("keeps lint/effects-allowlist.json valid, sorted, and free of stale entries", () => {
    const parsed: unknown = JSON.parse(readText("lint/effects-allowlist.json"));
    expect(Array.isArray(parsed)).toBe(true);
    const entries = Array.isArray(parsed) ? parsed : [];

    const files: string[] = [];
    const problems = entries.flatMap((entry) => effectsEntryProblems(entry, files));
    if (files.join("\n") !== files.toSorted().join("\n")) {
      problems.push("entries must be sorted alphabetically by file");
    }
    expect(
      problems,
      "keep lint/effects-allowlist.json shrink-only and matching existing files",
    ).toEqual([]);
  });
});

const FRONTEND_STATE_CAPS = [
  "maxUseState",
  "maxStatefulEffects",
  "maxCarried",
  "maxModuleState",
] as const;

function effectsEntryProblems(entry: unknown, files: string[]): string[] {
  if (!isRecord(entry) || typeof entry.file !== "string" || typeof entry.reason !== "string") {
    return [`malformed entry: ${JSON.stringify(entry)}`];
  }
  const problems: string[] = [];
  if (!entry.reason.trim()) problems.push(`${entry.file}: missing reason`);
  if (files.includes(entry.file)) problems.push(`${entry.file}: duplicate allowlist entry`);
  files.push(entry.file);
  if (invalidCap(entry.effects, 0)) problems.push(`${entry.file}: effects must be an integer > 0`);
  if (!existsSync(path.join(ROOT, entry.file))) {
    problems.push(`${entry.file}: file no longer exists`);
  }
  return problems;
}

function invalidCap(value: unknown, minExclusive: number): boolean {
  return typeof value !== "number" || !Number.isInteger(value) || value <= minExclusive;
}

function frontendStateEntryProblems(
  entry: unknown,
  defaults: Record<(typeof FRONTEND_STATE_CAPS)[number], number>,
  seen: Set<string>,
  files: string[],
): string[] {
  if (!isRecord(entry) || typeof entry.file !== "string" || typeof entry.reason !== "string") {
    return [`malformed entry: ${JSON.stringify(entry)}`];
  }
  const problems: string[] = [];
  if (!entry.reason.trim()) problems.push(`${entry.file}: missing reason`);
  if (seen.has(entry.file)) problems.push(`${entry.file}: duplicate allowlist entry`);
  seen.add(entry.file);
  files.push(entry.file);

  if (FRONTEND_STATE_CAPS.every((cap) => entry[cap] === undefined)) {
    problems.push(`${entry.file}: must specify one of ${FRONTEND_STATE_CAPS.join(", ")}`);
  }
  for (const cap of FRONTEND_STATE_CAPS) {
    if (entry[cap] !== undefined && invalidCap(entry[cap], defaults[cap])) {
      problems.push(
        `${entry.file}: ${cap} must be an integer > ${defaults[cap]} (remove if at or below the default)`,
      );
    }
  }
  if (!existsSync(path.join(ROOT, entry.file))) {
    problems.push(`${entry.file}: file no longer exists`);
  }
  return problems;
}

const OFFLINE_CHANGE_KEYS: { version: string; keys: string[] } = offlineChangeKeys;
