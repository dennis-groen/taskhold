import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { beforeAll, describe, expect, inject, it } from "vitest";
import { z, type ZodType } from "zod";

import { householdWith, signUp, type TestUser } from "../test/harness.ts";
import { app } from "./app.ts";
import { env } from "./env.ts";
import { apiContract, breakingChanges, savedCopyBreaks, type ApiContract } from "./lib/contract.ts";

declare module "vitest" {
  export interface ProvidedContext {
    contractBase: string;
  }
}

const ROOT = path.resolve(import.meta.dirname, "../../..");
const API_FILE = "contract/api.json";
const OFFLINE_FILE = "contract/offline-changes.json";
const ACCEPTED_FILE = "contract/accepted-breaks.json";
const OFFLINE_CACHE = "packages/core/src/lib/offline-cache.ts";
const OFFLINE_CACHE_BEFORE_CORE = "apps/web/src/lib/offline-cache.ts";

const offlineEntries = z.array(
  z.object({
    change: z.string(),
    vars: z.unknown(),
    requests: z.array(z.object({ method: z.string(), path: z.string(), body: z.unknown() })),
  }),
);
type OfflineEntry = z.infer<typeof offlineEntries>[number];

const acceptedBreaks = z.array(
  z.object({ break: z.string(), reason: z.string().trim().min(1), test: z.string().min(1) }),
);

const jsonSchemas = z.record(z.string(), z.record(z.string(), z.unknown()));
const apiContractFile = z.object({
  requests: z.record(z.string(), jsonSchemas),
  responses: jsonSchemas,
});

function git(...args: string[]): string {
  return execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
}

function baseRef(): string | null {
  const configured = inject("contractBase");
  if (configured) return configured;
  try {
    return git("merge-base", "HEAD", "origin/main").trim();
  } catch {
    return null;
  }
}

function atBase(file: string): string | null {
  const ref = baseRef();
  if (!ref) return null;
  try {
    return git("show", `${ref}:${file}`);
  } catch {
    return null;
  }
}

function jsonAtBase<T>(file: string, schema: z.ZodType<T>): T | null {
  const text = atBase(file);
  return text === null ? null : schema.parse(JSON.parse(text));
}

function readJson<T>(file: string, schema: z.ZodType<T>): T {
  return schema.parse(JSON.parse(readFileSync(path.join(ROOT, file), "utf8")));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isZod(value: unknown): value is ZodType {
  return isObject(value) && "_zod" in value;
}

async function responseSchemas(): Promise<Record<string, ZodType>> {
  const features = path.join(import.meta.dirname, "features");
  const schemas: Record<string, ZodType> = {};
  for (const feature of readdirSync(features).toSorted()) {
    const file = `${feature}.schema.ts`;
    if (!readdirSync(path.join(features, feature)).includes(file)) continue;
    const exports: unknown = await import(path.join(features, feature, file));
    for (const [name, value] of Object.entries(isObject(exports) ? exports : {})) {
      if (!name.endsWith("Schema") || /(?:Record|Input)Schema$/.test(name)) continue;
      if (isZod(value)) schemas[`${feature}.${name}`] = value;
    }
  }
  return schemas;
}

async function currentContract(): Promise<ApiContract> {
  return apiContract(app, await responseSchemas());
}

function shapeOf(value: unknown): unknown {
  if (Array.isArray(value)) return [value.length > 0 ? shapeOf(value[0]) : "empty"];
  if (value === null) return "null";
  if (!isObject(value)) return typeof value;
  return Object.fromEntries(
    Object.entries(value)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([key, each]) => [key, shapeOf(each)]),
  );
}

const offlineVersion = (source: string | null) => source?.match(/const VERSION = "([^"]+)";/)?.[1];

const NEVER_SAVED = new Set(["households.invitePreviewSchema"]);

function savedByPhones({ requests, responses }: ApiContract): ApiContract {
  const saved = Object.entries(responses).filter(([name]) => !NEVER_SAVED.has(name));
  return { requests, responses: Object.fromEntries(saved) };
}

function startsWithNothingSaved(): boolean {
  const now = offlineVersion(readFileSync(path.join(ROOT, OFFLINE_CACHE), "utf8"));
  const before = offlineVersion(atBase(OFFLINE_CACHE) ?? atBase(OFFLINE_CACHE_BEFORE_CORE));
  if (!now || !before) throw new Error(`No VERSION in ${OFFLINE_CACHE}, here or on main`);
  return before !== now;
}

function offlineBreaks(base: OfflineEntry[], current: OfflineEntry[]): string[] {
  const entries = new Map(current.map((entry) => [entry.change, entry]));
  return base.flatMap(({ change, vars }) => {
    const entry = entries.get(change);
    if (!entry) return [];
    const [was, is] = [JSON.stringify(shapeOf(vars)), JSON.stringify(shapeOf(entry.vars))];
    return was === is ? [] : [`offline change ${change}: its variables were ${was}, are ${is}`];
  });
}

function testFileText(): string {
  return ["apps/api/src", "apps/web/src", "packages/core/src"]
    .flatMap((dir) =>
      readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
        .filter((file) => /\.test\.tsx?$/.test(file))
        .map((file) => readFileSync(path.join(ROOT, dir, file), "utf8")),
    )
    .join("\n");
}

function errorCodeIn(text: string): string | null {
  try {
    const body: unknown = JSON.parse(text);
    const error = isObject(body) ? body.error : null;
    const code = isObject(error) ? error.code : null;
    return typeof code === "string" ? code : null;
  } catch {
    return null;
  }
}

describe("API contract", () => {
  it("matches contract/api.json (pnpm contract:update writes it)", async () => {
    const contract = await currentContract();
    await expect(`${JSON.stringify(contract, null, 2)}\n`).toMatchFileSnapshot(
      `../../../${API_FILE}`,
    );
  });

  it("breaks nothing older apps or changes waiting on phones rely on, unless accepted", async () => {
    const baseApi = jsonAtBase(API_FILE, apiContractFile);
    const baseOffline = jsonAtBase(OFFLINE_FILE, offlineEntries);
    const breaks = [
      ...(baseApi ? breakingChanges(baseApi, await currentContract()) : []),
      ...(baseOffline && !startsWithNothingSaved()
        ? offlineBreaks(baseOffline, readJson(OFFLINE_FILE, offlineEntries))
        : []),
    ];
    const accepted = new Set(readJson(ACCEPTED_FILE, acceptedBreaks).map((entry) => entry.break));
    expect(
      breaks.filter((each) => !accepted.has(each)),
      `These break apps from before this change. Fix them, or add each to ${ACCEPTED_FILE} with ` +
        "the reason and the name of a test that sends the older app's request (or replays the " +
        "older change) and passes",
    ).toEqual([]);
  });

  it("can still read what older apps saved on phones, unless accepted", async () => {
    const base = jsonAtBase(API_FILE, apiContractFile);
    const breaks =
      base && !startsWithNothingSaved()
        ? savedCopyBreaks(savedByPhones(base), await currentContract())
        : [];
    const accepted = new Set(readJson(ACCEPTED_FILE, acceptedBreaks).map((entry) => entry.break));
    expect(
      breaks.filter((each) => !accepted.has(each)),
      "After an update a phone shows the copy the older app saved until the API answers. Read a " +
        `missing field as something true in packages/core, then add each to ${ACCEPTED_FILE} with ` +
        "the reason and the name of a test that reads the older copy",
    ).toEqual([]);
  });

  it("names an existing test for every accepted break", () => {
    const tests = testFileText();
    const entries = readJson(ACCEPTED_FILE, acceptedBreaks);
    expect(entries.filter((entry) => !tests.includes(JSON.stringify(entry.test)))).toEqual([]);
  });
});

describe("offline changes, as phones send them", () => {
  let person: TestUser;

  beforeAll(async () => {
    person = await signUp("Ana");
    await householdWith(person);
  });

  async function refused(entries: OfflineEntry[]): Promise<Map<string, string>> {
    const found = new Map<string, string>();
    for (const { change, requests } of entries) {
      for (const { method, path: url, body } of requests) {
        const response = await app.request(url, {
          method,
          headers: {
            cookie: person.cookie,
            origin: new URL(env.BETTER_AUTH_URL).origin,
            "content-type": "application/json",
          },
          ...(body !== null && { body: JSON.stringify(body) }),
        });
        const text = await response.text();
        const code = response.ok ? null : errorCodeIn(text);
        if (response.status >= 500 || (!response.ok && (!code || code === "INVALID_REQUEST"))) {
          found.set(`${change}: ${method} ${url}`, `${response.status} ${text.slice(0, 200)}`);
        }
      }
    }
    return found;
  }

  it("accepts every request this app's offline changes send as valid", async () => {
    const entries = readJson(OFFLINE_FILE, offlineEntries);
    expect(entries.length).toBeGreaterThan(0);
    expect(Object.fromEntries(await refused(entries))).toEqual({});
  });

  it("still accepts main's requests, unless the break is accepted", async () => {
    const accepted = new Set(readJson(ACCEPTED_FILE, acceptedBreaks).map((entry) => entry.break));
    const refusals = await refused(jsonAtBase(OFFLINE_FILE, offlineEntries) ?? []);
    const breaks = [...refusals]
      .map(([request, answer]) => [`offline request from main ${request}: refused`, answer])
      .filter(([each = ""]) => !accepted.has(each));
    expect(
      Object.fromEntries(breaks),
      `Older apps and changes waiting on phones send these. Accept them in ${ACCEPTED_FILE} ` +
        "(the key is the break) only with the reason and a test, as for other breaks",
    ).toEqual({});
  });
});
