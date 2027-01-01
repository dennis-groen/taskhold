import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { parseSync } from "oxc-parser";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");

type Package = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};
const parsePackage: (text: string) => Package = JSON.parse;

function readText(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function listFiles(relDir: string): string[] {
  return readdirSync(path.join(ROOT, relDir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(ROOT, path.join(entry.parentPath, entry.name)))
    .map((file) => file.replaceAll("\\", "/"))
    .toSorted();
}

function importsOf(file: string): string[] {
  const { program, module } = parseSync(file, readText(file));
  if (program.body.length === 0) return [];
  return [
    ...module.staticImports.map(({ moduleRequest }) => moduleRequest.value),
    ...module.staticExports.flatMap(({ entries }) =>
      entries.flatMap(({ moduleRequest }) => (moduleRequest ? [moduleRequest.value] : [])),
    ),
    ...module.dynamicImports.map(({ moduleRequest }) =>
      readText(file).slice(moduleRequest.start, moduleRequest.end).replaceAll(/["']/g, ""),
    ),
  ];
}

describe("the package both apps share (packages/core)", () => {
  const core = parsePackage(readText("packages/core/package.json"));
  const sources = listFiles("packages/core/src").filter((file) => !file.endsWith(".test.ts"));

  it("needs nothing a phone app doesn't have", () => {
    expect(
      Object.keys({ ...core.dependencies, ...core.peerDependencies }).toSorted(),
      "a new dependency has to run in React Native too: check it does, then add it here",
    ).toEqual([
      "@tanstack/query-persist-client-core",
      "@tanstack/react-query",
      "@taskhold/api",
      "react",
    ]);
  });

  it("imports only its own files and those dependencies", () => {
    const allowed = Object.keys({ ...core.dependencies, ...core.peerDependencies });
    const others = sources.flatMap((file) =>
      importsOf(file)
        .filter((source) => !source.startsWith("."))
        .filter((source) => !allowed.some((name) => `${source}/`.startsWith(`${name}/`)))
        .map((source) => `${file}: ${source}`),
    );
    expect(others).toEqual([]);
  });

  it("holds no components", () => {
    expect(
      listFiles("packages/core/src").filter((file) => !file.endsWith(".ts")),
      "draw it in the app: shared code is .ts only",
    ).toEqual([]);
  });

  it("typechecks without a browser's or Node's globals", () => {
    const config: unknown = JSON.parse(readText("packages/core/tsconfig.build.json"));
    const options = isRecord(config) ? config.compilerOptions : null;
    expect(isRecord(options) && { types: options.types, lib: options.lib }).toEqual({
      types: [],
      lib: undefined,
    });
    expect(readText("tsconfig.base.json")).not.toMatch(/"DOM/i);
  });

  it("has every shared role: requests, queries, changes and commands aren't written in an app", () => {
    expect(
      [...listFiles("apps/web/src"), ...listFiles("apps/mobile/src")].filter((file) =>
        /(?:\.(?:api|queries|changes)|-commands)(?:\.test)?\.ts$/.test(file),
      ),
      "put it in packages/core/src/features, so every app does the same thing",
    ).toEqual([]);
  });

  it("only names features the API or the web app knows", () => {
    const names = new Set(
      ["apps/api/src/features", "apps/web/src/features"].flatMap((dir) =>
        listFiles(dir).map((file) => file.split("/")[4]),
      ),
    );
    const unknown = sources
      .filter((file) => file.startsWith("packages/core/src/features/"))
      .filter((file) => !names.has(file.split("/")[4]));
    expect(unknown).toEqual([]);
  });

  it.each(["web", "mobile"])("uses the same version as the %s app of what they share", (name) => {
    const app = parsePackage(readText(`apps/${name}/package.json`));
    const inApp = { ...app.devDependencies, ...app.dependencies };
    const inCore = { ...core.devDependencies, ...core.dependencies, ...core.peerDependencies };
    const different = Object.entries(inCore)
      .filter(([dependency, version]) => (inApp[dependency] ?? version) !== version)
      .map(
        ([dependency, version]) => `${dependency}: core ${version}, ${name} ${inApp[dependency]}`,
      );
    expect(different, "two versions would load two copies").toEqual([]);
  });
});

it("copies every workspace package's package.json into the Docker build before installing", () => {
  const packages = ["apps", "packages"].flatMap((dir) =>
    readdirSync(path.join(ROOT, dir)).map((name) => `${dir}/${name}`),
  );
  const copied = [...readText("Dockerfile").matchAll(/^COPY (\S+)\/package\.json \1\/$/gm)].map(
    ([, dir]) => dir,
  );
  expect(copied.toSorted()).toEqual(packages.toSorted());
});
