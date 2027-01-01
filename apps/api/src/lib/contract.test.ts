import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { apiContract, breakingChanges, savedCopyBreaks } from "./contract.ts";
import { validate } from "./validation.ts";

function contractOf(body: z.ZodType, answer: z.ZodType) {
  const app = new Hono().post("/things", validate("json", body), (c) => c.body(null, 204));
  return apiContract(app, { "things.thingSchema": answer });
}

const body = z.object({ name: z.string().min(1).max(60), note: z.string().optional() });
const answer = z.object({ id: z.string(), unit: z.enum(["day", "week"]), done: z.boolean() });
const base = contractOf(body, answer);

describe("breakingChanges", () => {
  it.each([
    ["a tighter limit", body.extend({ name: z.string().min(1).max(40) }), "maxLength 60 → 40"],
    ["a new required field", body.extend({ zone: z.string() }), "json.zone: now required"],
    [
      "an optional field made required",
      body.extend({ note: z.string() }),
      "json.note: now required",
    ],
    ["a field no longer read", body.omit({ note: true }), "json.note: no longer read"],
  ])("finds %s in a request", (_name, changed, found) => {
    const [only, ...rest] = breakingChanges(base, contractOf(changed, answer));
    expect(rest).toEqual([]);
    expect(only).toContain(found);
  });

  it.each([
    ["a new enum member", answer.extend({ unit: z.enum(["day", "week", "month"]) }), '"month"'],
    ["a field that may be missing", answer.extend({ done: z.boolean().optional() }), "done: may"],
    ["a field that may be null", answer.extend({ done: z.boolean().nullable() }), '"null"'],
    ["a changed type", answer.extend({ done: z.string() }), 'send "string"'],
  ])("finds %s in a response", (_name, changed, found) => {
    const [only, ...rest] = breakingChanges(base, contractOf(body, changed));
    expect(rest).toEqual([]);
    expect(only).toContain(found);
  });

  it("finds a changed value type in a record", () => {
    const counts = z.object({ counts: z.record(z.string(), z.number()) });
    const changed = z.object({ counts: z.record(z.string(), z.string()) });
    expect(breakingChanges(contractOf(body, counts), contractOf(body, changed))).toEqual([
      'response things.thingSchema.counts{}: may now send "string", and older apps read "number"',
    ]);
  });

  it("finds a request that may no longer hold more than it names", () => {
    expect(breakingChanges(base, contractOf(z.strictObject(body.shape), answer))).toEqual([
      "request POST /things json{}: no more allowed, and older apps may send more",
    ]);
  });

  it("finds a route that's gone", () => {
    const app = new Hono().post("/other", (c) => c.body(null, 204));
    expect(breakingChanges(base, apiContract(app, { "things.thingSchema": answer }))).toContain(
      "request POST /things: gone, and older apps still call it",
    );
  });

  it.each([
    ["an optional request field", contractOf(body.extend({ pin: z.boolean().optional() }), answer)],
    ["a looser request limit", contractOf(body.extend({ name: z.string().max(80) }), answer)],
    ["a response field", contractOf(body, answer.extend({ pinned: z.boolean() }))],
    ["a response enum member fewer", contractOf(body, answer.extend({ unit: z.enum(["day"]) }))],
    ["a description", contractOf(body, answer.extend({ done: z.boolean().describe("Done") }))],
  ])("lets %s through", (_name, changed) => {
    expect(breakingChanges(base, changed)).toEqual([]);
  });
});

describe("savedCopyBreaks", () => {
  const at = "saved copy things.thingSchema";

  it.each([
    [
      "a field older copies lack",
      answer.extend({ notes: z.string().nullable() }),
      `${at}.notes: now always sent`,
    ],
    [
      "a value this app no longer knows",
      answer.extend({ unit: z.enum(["day"]) }),
      `${at}.unit: may hold "week"`,
    ],
    ["a changed type", answer.extend({ done: z.string() }), `${at}.done: may hold "boolean"`],
  ])("finds %s", (_name, changed, found) => {
    const [only, ...rest] = savedCopyBreaks(base, contractOf(body, changed));
    expect(rest).toEqual([]);
    expect(only).toContain(found);
  });

  it.each([
    ["an optional new field", answer.extend({ notes: z.string().optional() })],
    ["a field that's gone", answer.omit({ done: true })],
    ["a new enum member", answer.extend({ unit: z.enum(["day", "week", "month"]) })],
  ])("accepts %s", (_name, changed) => {
    expect(savedCopyBreaks(base, contractOf(body, changed))).toEqual([]);
  });
});
