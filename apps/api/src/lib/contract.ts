// The API's contract with apps already on people's phones (CODING_STANDARDS.md: Older apps), as
// JSON Schema: what every route checks of a request, and the shapes responses are built from. An
// older app keeps sending what it always sent and reading what it always read, so a change is safe
// when, for requests, everything the older app sends is still accepted, and for responses,
// everything the API now sends is something the older app could read. breakingChanges says where
// that fails. app.contract.test.ts writes the contract to contract/api.json and compares it with
// main's.
import { z, type ZodType } from "zod";

import { instantSchema, plainDateSchema } from "../db/zod.ts";
import { validatedBy } from "./validation.ts";

/** A JSON Schema, as zod writes one */
export type JsonSchema = { [keyword: string]: unknown };

export type ApiContract = {
  /** Every route, "POST /api/chores", with what it checks of each part of the request it reads */
  requests: Record<string, Record<string, JsonSchema>>;
  /** Response shapes by "feature.name" of their schema */
  responses: Record<string, JsonSchema>;
};

/** The contract of `app`'s routes, with `responses` as the shapes they answer with */
export function apiContract(
  app: { routes: readonly { method: string; path: string; handler: object }[] },
  responses: Record<string, ZodType>,
): ApiContract {
  const requests: ApiContract["requests"] = {};
  for (const { method, path, handler } of app.routes) {
    const route = (requests[`${method} ${path}`] ??= {});
    const checked = validatedBy(handler);
    if (checked) route[checked.target] = toJsonSchema(checked.schema, "input");
  }
  const shapes = Object.entries(responses).map(([name, schema]): [string, JsonSchema] => [
    name,
    toJsonSchema(schema, "output"),
  ]);
  return { requests: sortedByKey(requests), responses: sortedByKey(Object.fromEntries(shapes)) };
}

function toJsonSchema(schema: ZodType, io: "input" | "output"): JsonSchema {
  const { $schema: _version, ...json } = z.toJSONSchema(schema, {
    io,
    unrepresentable: "any",
    // Temporal values go over the wire as their ISO strings
    override: ({ zodSchema, jsonSchema }) => {
      if (zodSchema === plainDateSchema) Object.assign(jsonSchema, DATE);
      if (zodSchema === instantSchema) Object.assign(jsonSchema, INSTANT);
    },
  });
  return json;
}

const DATE = { type: "string", format: "date" };
const INSTANT = { type: "string", format: "date-time" };

function sortedByKey<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).toSorted(([a], [b]) => a.localeCompare(b)));
}

/**
 * Every way `current` would break an older app built against `base`: a sentence for each, naming
 * the route or response and the field. Adding routes, optional request fields and response fields
 * breaks nothing.
 */
export function breakingChanges(base: ApiContract, current: ApiContract): string[] {
  const breaks: string[] = [];
  for (const [route, parts] of Object.entries(base.requests)) {
    const now = current.requests[route];
    if (!now) {
      breaks.push(`request ${route}: gone, and older apps still call it`);
      continue;
    }
    for (const part of new Set([...Object.keys(parts), ...Object.keys(now)])) {
      breaks.push(...within(parts[part] ?? {}, now[part] ?? {}, `request ${route} ${part}`, SENDS));
    }
  }
  for (const [name, schema] of Object.entries(base.responses)) {
    const now = current.responses[name];
    if (now) breaks.push(...within(now, schema, `response ${name}`, READS));
    else breaks.push(`response ${name}: gone (accept this if only its schema was renamed)`);
  }
  return breaks;
}

/** How a mismatch reads, for a request (older apps send it) or a response (older apps read it) */
type Direction = {
  request: boolean;
  value: (value: string) => string;
  other: (allowed: string) => string;
  required: string;
  /** A changed type, from `narrow`'s to `wide`'s */
  type: (narrow: string, wide: string) => string;
};

const SENDS: Direction = {
  request: true,
  value: (value) => `no longer accepts ${value}, which older apps may send`,
  other: (allowed) => `accepts only ${allowed} now`,
  required: "now required, and older apps may not send it",
  type: (sent, accepted) => `older apps send ${sent}, the API now takes ${accepted}`,
};

const READS: Direction = {
  request: false,
  value: (value) => `may now send ${value}, which older apps don't know`,
  other: (allowed) => `may now send more than ${allowed}, which is all older apps know`,
  required: "may now be missing, and older apps expect it",
  type: (sent, read) => `may now send ${sent}, and older apps read ${read}`,
};

const ANNOTATIONS = new Set(["title", "description", "default", "examples", "deprecated", "id"]);
const BOUNDS = [
  ["minimum", "maximum"],
  ["exclusiveMinimum", "exclusiveMaximum"],
  ["minLength", "maxLength"],
  ["minItems", "maxItems"],
] as const;
const CHECKED = new Set<string>(
  ["type", "enum", "const", "anyOf", "oneOf", "properties", "required", "items"]
    .concat(["prefixItems", "pattern", "format", "additionalProperties"])
    .concat(BOUNDS.flat()),
);

const isSchema = (value: unknown): value is JsonSchema =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asSchema = (value: unknown): JsonSchema => (isSchema(value) ? value : {});
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const show = (value: unknown) => JSON.stringify(value ?? "none");
const isAny = (schema: JsonSchema) => Object.keys(schema).every((key) => ANNOTATIONS.has(key));

/** A schema's alternatives: its anyOf/oneOf branches, or one per type of a multi-type schema */
function branches(schema: JsonSchema): JsonSchema[] {
  const options = list(schema.anyOf ?? schema.oneOf);
  if (options.length > 0) return options.flatMap((option) => branches(asSchema(option)));
  return list(schema.type).length > 0
    ? list(schema.type).map((type) => ({ ...schema, type }))
    : [schema];
}

/** Where a value of `narrow` might not be a value of `wide`, as sentences */
function within(narrow: JsonSchema, wide: JsonSchema, at: string, way: Direction): string[] {
  if (isAny(wide)) return [];
  const narrowOptions = branches(narrow);
  if (narrowOptions.length > 1) {
    return [...new Set(narrowOptions.flatMap((option) => within(option, wide, at, way)))];
  }
  const wideOptions = branches(wide);
  if (wideOptions.length === 1) return withinOne(narrow, wide, at, way);
  const tries = wideOptions.map((option) => within(narrow, option, at, way));
  if (tries.some((problems) => problems.length === 0)) return [];
  // Report against the branch of the same type, or say the type changed
  const sameType = wideOptions.findIndex((option) => option.type === narrow.type);
  return tries[sameType] ?? [`${at}: changed type`];
}

function withinOne(narrow: JsonSchema, wide: JsonSchema, at: string, way: Direction): string[] {
  const values = valuesOf(narrow);
  if (values.length > 0) {
    return values
      .filter((value) => !accepts(wide, value))
      .map((value) => `${at}: ${way.value(show(value))}`);
  }
  const allowed = valuesOf(wide);
  if (allowed.length > 0) return [`${at}: ${way.other(allowed.map(show).join(", "))}`];
  if (wide.type !== undefined && narrow.type !== wide.type) {
    const widened = narrow.type === "integer" && wide.type === "number";
    if (!widened) return [`${at}: ${way.type(show(narrow.type ?? "anything"), show(wide.type))}`];
  }
  return [
    ...boundsWithin(narrow, wide, at),
    ...propertiesWithin(narrow, wide, at, way),
    ...itemsWithin(narrow, wide, at, way),
    ...otherKeywords(narrow, wide, at),
  ];
}

const valuesOf = (schema: JsonSchema) => ("const" in schema ? [schema.const] : list(schema.enum));

/** Limits `wide` sets that `narrow` doesn't meet: a higher minimum, a new pattern */
function boundsWithin(narrow: JsonSchema, wide: JsonSchema, at: string): string[] {
  const problems: string[] = [];
  for (const [low, high] of BOUNDS) {
    const wideLow = wide[low];
    const wideHigh = wide[high];
    if (typeof wideLow === "number" && !(Number(narrow[low]) >= wideLow)) {
      problems.push(`${at}: ${low} ${show(narrow[low])} → ${wideLow}`);
    }
    if (typeof wideHigh === "number" && !(Number(narrow[high]) <= wideHigh)) {
      problems.push(`${at}: ${high} ${show(narrow[high])} → ${wideHigh}`);
    }
  }
  for (const keyword of ["pattern", "format"]) {
    if (wide[keyword] !== undefined && narrow[keyword] !== wide[keyword]) {
      problems.push(`${at}: ${keyword} ${show(narrow[keyword])} → ${show(wide[keyword])}`);
    }
  }
  return problems;
}

function propertiesWithin(narrow: JsonSchema, wide: JsonSchema, at: string, way: Direction) {
  const problems: string[] = [];
  const wideProperties = asSchema(wide.properties);
  for (const [name, schema] of Object.entries(asSchema(narrow.properties))) {
    const there = wideProperties[name];
    if (there !== undefined) {
      problems.push(...within(asSchema(schema), asSchema(there), `${at}.${name}`, way));
    } else if (way.request) {
      problems.push(`${at}.${name}: no longer read, and older apps send it`);
    }
  }
  const narrowRequired = new Set(list(narrow.required));
  for (const name of list(wide.required)) {
    const field = typeof name === "string" ? name : show(name);
    if (!narrowRequired.has(name)) problems.push(`${at}.${field}: ${way.required}`);
  }
  return problems;
}

function itemsWithin(narrow: JsonSchema, wide: JsonSchema, at: string, way: Direction) {
  const problems = [
    ...extrasWithin(narrow.items, wide.items, `${at}[]`, way),
    ...extrasWithin(narrow.additionalProperties, wide.additionalProperties, `${at}{}`, way),
  ];
  const narrowPrefix = list(narrow.prefixItems);
  for (const [index, item] of list(wide.prefixItems).entries()) {
    const mine = asSchema(narrowPrefix[index] ?? narrow.items);
    problems.push(...within(mine, asSchema(item), `${at}[${index}]`, way));
  }
  return problems;
}

/**
 * What else an array or object may hold (`items`, `additionalProperties`): a schema for each, or
 * false for nothing more. Missing or true is anything.
 */
function extrasWithin(narrow: unknown, wide: unknown, at: string, way: Direction): string[] {
  if (wide === undefined || wide === true || narrow === false) return [];
  // Older apps ignore what they don't know in a response; only a request can be turned down for it
  if (wide === false)
    return way.request ? [`${at}: no more allowed, and older apps may send more`] : [];
  return within(asSchema(narrow), asSchema(wide), at, way);
}

/** Keywords this comparison doesn't know: any difference counts, to be safe */
function otherKeywords(narrow: JsonSchema, wide: JsonSchema, at: string): string[] {
  return [...new Set([...Object.keys(narrow), ...Object.keys(wide)])]
    .filter((keyword) => !CHECKED.has(keyword) && !ANNOTATIONS.has(keyword))
    .filter((keyword) => JSON.stringify(narrow[keyword]) !== JSON.stringify(wide[keyword]))
    .map((keyword) => `${at}: ${keyword} changed`);
}

/** Whether the schema accepts a plain value (an enum or const member) */
function accepts(schema: JsonSchema, value: unknown): boolean {
  if (isAny(schema)) return true;
  const options = list(schema.anyOf ?? schema.oneOf);
  if (options.length > 0) return options.some((option) => accepts(asSchema(option), value));
  const allowed = valuesOf(schema);
  if (allowed.length > 0) return allowed.includes(value);
  const types = schema.type === undefined ? [] : [schema.type].flat();
  if (types.length > 0 && !types.some((type) => isOfType(value, type))) return false;
  return withinLimits(schema, value);
}

function withinLimits(schema: JsonSchema, value: unknown): boolean {
  const { minimum, maximum, minLength, maxLength, pattern } = schema;
  if (typeof value === "number") {
    return !(Number(minimum) > value) && !(Number(maximum) < value);
  }
  if (typeof value !== "string") return true;
  if (Number(minLength) > value.length || Number(maxLength) < value.length) return false;
  return typeof pattern !== "string" || new RegExp(pattern, "u").test(value);
}

function isOfType(value: unknown, type: unknown): boolean {
  if (type === "null") return value === null;
  if (type === "integer") return Number.isInteger(value);
  if (type === "array") return Array.isArray(value);
  if (type === "object") return isSchema(value);
  return typeof value === type;
}
