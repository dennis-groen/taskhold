import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { API_PROBES } from "./lint-probes/api.ts";
import { CORE_PROBES } from "./lint-probes/core.ts";
import { LOCAL_PROBES, PROBE_EFFECTS_ALLOWLIST } from "./lint-probes/local.ts";
import type { Probe } from "./lint-probes/probe.ts";
import { WEB_PROBES } from "./lint-probes/web.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

const PROBES: Probe[] = [...API_PROBES, ...WEB_PROBES, ...CORE_PROBES, ...LOCAL_PROBES];

type Diagnostic = {
  message: string;
  code: string;
  help?: string;
  filename: string;
  labels?: { span: { line: number } }[];
};

function parseJsonc(source: string): unknown {
  const withoutComments = source.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*/g, (match) =>
    match.startsWith("//") ? "" : match,
  );
  return JSON.parse(withoutComments);
}

const parseReport: (text: string) => { diagnostics: Diagnostic[] } = JSON.parse;

function collectMessages(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(collectMessages);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, nested]) =>
    key === "message" && typeof nested === "string" ? [nested] : collectMessages(nested),
  );
}

const configSource = readFileSync(path.join(ROOT, ".oxlintrc.json"), "utf8");
let tree = "";
let diagnostics: Diagnostic[] = [];

beforeAll(() => {
  tree = mkdtempSync(path.join(tmpdir(), "taskhold-lint-rules-"));
  cpSync(path.join(ROOT, "lint"), path.join(tree, "lint"), { recursive: true });
  writeFileSync(
    path.join(tree, "lint/effects-allowlist.json"),
    JSON.stringify(PROBE_EFFECTS_ALLOWLIST),
  );
  writeFileSync(
    path.join(tree, ".oxlintrc.json"),
    configSource.replace(/"typeAware":\s*true/, '"typeAware": false'),
  );

  const byFile = Map.groupBy(PROBES, (probe) => probe.file);
  for (const [file, probes] of byFile) {
    mkdirSync(path.dirname(path.join(tree, file)), { recursive: true });
    writeFileSync(path.join(tree, file), `${probes.map((probe) => probe.line).join("\n")}\n`);
  }

  const run = spawnSync(
    path.join(ROOT, "node_modules/.bin/oxlint"),
    ["-c", ".oxlintrc.json", "--format", "json", "."],
    { cwd: tree, encoding: "utf8" },
  );
  if (!run.stdout.startsWith("{")) {
    throw new Error(`oxlint didn't lint the probes:\n${run.stdout}${run.stderr}`);
  }
  diagnostics = parseReport(run.stdout).diagnostics;
});

afterAll(() => {
  if (tree) rmSync(tree, { recursive: true, force: true });
});

function diagnosticsAt(probe: Probe): Diagnostic[] {
  const lineNumber =
    PROBES.filter((other) => other.file === probe.file).findIndex((other) => other === probe) + 1;
  return diagnostics.filter(
    (diagnostic) =>
      diagnostic.filename === probe.file &&
      diagnostic.labels?.some((label) => label.span.line === lineNumber),
  );
}

describe("lint rules", () => {
  it("has a probe for every rule message in .oxlintrc.json", () => {
    const probed = new Set(PROBES.map((probe) => probe.expect));
    const missing = [...new Set(collectMessages(parseJsonc(configSource)))].filter(
      (message) => !probed.has(message),
    );
    expect(missing, "add a probe that breaks each of these rules to PROBES").toEqual([]);
  });

  it.each(PROBES.filter((probe) => probe.expect !== null))("$file: $line", (probe) => {
    const found = diagnosticsAt(probe).map((d) => `${d.message} ${d.help ?? ""}`);
    expect(
      found.some((text) => text.includes(probe.expect ?? "")),
      `expected "${probe.expect}", got ${JSON.stringify(found)}`,
    ).toBe(true);
  });

  it.each(PROBES.filter((probe) => probe.expect === null))("allows $file: $line", (probe) => {
    const restricted = diagnosticsAt(probe).filter((d) =>
      /no-restricted|frontend-state|no-fixed-wait|no-new-effects|own-feature/.test(d.code),
    );
    expect(restricted.map((d) => d.help ?? d.message)).toEqual([]);
  });
});
