import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");

// ~5,500 tokens (~22 KB at 4 bytes/token) keeps source and test files small enough to read in full
const MAX_TOKENS = 5500;
// Shrink-only ratchet step: once an allowlisted file drops by at least this many tokens, tighten its cap
const RATCHET_STEP = 500;

const SCAN_ROOTS = ["apps", "test", "e2e", "lint", "scripts"];
const SOURCE_EXT = /\.(?:ts|tsx|js|mjs|cjs|sh)$/;
const SKIP_DIRS = new Set(["node_modules", "dist", ".data", "drizzle", "public", "test-results"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function estimateTokens(filePath: string): number {
  return Math.ceil(statSync(filePath).size / 4);
}

function isGeneratedOrVendor(relPath: string): boolean {
  return (
    relPath.endsWith("routeTree.gen.ts") ||
    relPath.endsWith("auth.table.ts") ||
    relPath.includes("/src/paraglide/") ||
    relPath.includes("/components/ui/")
  );
}

function listSourceFiles(dir: string): string[] {
  const full = path.join(ROOT, dir);
  if (!existsSync(full)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      results.push(...listSourceFiles(path.join(dir, entry.name)));
    } else if (entry.isFile()) {
      const rel = path.join(dir, entry.name).split(path.sep).join("/");
      if (SOURCE_EXT.test(rel) && !isGeneratedOrVendor(rel)) {
        results.push(rel);
      }
    }
  }
  return results;
}

function loadAllowlist(): unknown[] {
  const raw: unknown = JSON.parse(
    readFileSync(path.join(ROOT, "lint/file-size-allowlist.json"), "utf8"),
  );
  if (!Array.isArray(raw)) {
    throw new Error("lint/file-size-allowlist.json must be a JSON array");
  }
  return raw;
}

function allowlistEntryProblems(
  entry: unknown,
  seen: Set<string>,
  files: string[],
  caps: Map<string, number>,
): string[] {
  if (
    !isRecord(entry) ||
    typeof entry.file !== "string" ||
    typeof entry.maxTokens !== "number" ||
    typeof entry.reason !== "string"
  ) {
    return [`malformed entry: ${JSON.stringify(entry)}`];
  }
  const problems: string[] = [];
  if (!entry.reason.trim()) problems.push(`${entry.file}: missing reason`);
  if (seen.has(entry.file)) problems.push(`${entry.file}: duplicate allowlist entry`);
  seen.add(entry.file);
  files.push(entry.file);

  if (!Number.isInteger(entry.maxTokens) || entry.maxTokens <= MAX_TOKENS) {
    problems.push(
      `${entry.file}: maxTokens must be an integer > ${MAX_TOKENS} (remove if at or below the default)`,
    );
  }
  const abs = path.join(ROOT, entry.file);
  if (!existsSync(abs)) {
    problems.push(`${entry.file}: file no longer exists`);
    return problems;
  }
  const actual = estimateTokens(abs);
  if (actual <= MAX_TOKENS) {
    problems.push(
      `${entry.file}: now ${actual} tokens (<= ${MAX_TOKENS}); remove from lint/file-size-allowlist.json`,
    );
  } else if (actual <= entry.maxTokens - RATCHET_STEP) {
    problems.push(
      `${entry.file}: shrunk to ${actual} tokens (cap is ${entry.maxTokens}); tighten maxTokens in lint/file-size-allowlist.json`,
    );
  }
  caps.set(entry.file, entry.maxTokens);
  return problems;
}

describe("file size ceiling", () => {
  it("keeps source and test files within the token ceiling and lint/file-size-allowlist.json shrink-only", () => {
    const entries = loadAllowlist();
    const seen = new Set<string>();
    const allowlistedFiles: string[] = [];
    const caps = new Map<string, number>();

    const problems = entries.flatMap((entry) =>
      allowlistEntryProblems(entry, seen, allowlistedFiles, caps),
    );
    if (allowlistedFiles.join("\n") !== allowlistedFiles.toSorted().join("\n")) {
      problems.push("lint/file-size-allowlist.json entries must be sorted alphabetically by file");
    }

    const files = SCAN_ROOTS.flatMap(listSourceFiles).toSorted();
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const tokens = estimateTokens(path.join(ROOT, file));
      const cap = caps.get(file) ?? MAX_TOKENS;
      if (tokens > cap) {
        const label = caps.has(file)
          ? `its allowlisted cap of ${cap}`
          : `the ${MAX_TOKENS}-token ceiling`;
        problems.push(`${file}: ~${tokens} tokens exceeds ${label} — split the file instead`);
      }
    }

    expect(
      problems,
      "keep source and test files under the token ceiling and lint/file-size-allowlist.json shrink-only",
    ).toEqual([]);
  });
});
