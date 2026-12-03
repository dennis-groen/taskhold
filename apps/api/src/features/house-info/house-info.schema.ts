// The feature's contract: request input and the shapes returned to clients, as zod schemas and
// their inferred types. Each kind of entry has its own fields; every entry also goes out with a
// title and plain lines (entry-lines.ts), so an app that doesn't know a kind can still show it
// (docs/adr/0004-entries-carry-display-lines.md).
import { z } from "zod";

import { instantSchema } from "../../db/zod.ts";
import { PHONE_CHARACTERS } from "./entry-lines.ts";

const required = (max: number, empty: string) =>
  z.string().trim().min(1, empty).max(max, `Keep it under ${max} characters.`);

const optional = (max: number) =>
  z.string().trim().max(max, `Keep it under ${max} characters.`).default("");

export const WIFI_SECURITY = ["WPA", "WEP", "nopass"] as const;

const wifiFields = z.object({
  network: required(60, "Write the network's name."),
  // Not trimmed: a space can be part of a password
  password: z.string().max(200, "Keep it under 200 characters.").default(""),
  security: z.enum(WIFI_SECURITY).default("WPA"),
});

const codeFields = z.object({
  label: required(60, "Write what the code is for."),
  code: required(200, "Write the code."),
});

const contactFields = z.object({
  name: required(60, "Write who it is."),
  role: optional(60),
  phone: z
    .string()
    .trim()
    .max(40, "Keep it under 40 characters.")
    .regex(PHONE_CHARACTERS, "Use only digits, spaces and + ( ) - . * #."),
});

const noteFields = z.object({
  title: required(60, "Give it a title."),
  text: optional(2000),
});

/** What an entry says: its kind, that kind's fields, and whether its secret line is hidden */
export const entryContent = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("wifi"), fields: wifiFields, sensitive: z.boolean().default(true) }),
  z.object({ kind: z.literal("code"), fields: codeFields, sensitive: z.boolean().default(true) }),
  // A contact has no secret line
  z.object({
    kind: z.literal("contact"),
    fields: contactFields,
    sensitive: z.literal(false).default(false),
  }),
  z.object({ kind: z.literal("note"), fields: noteFields, sensitive: z.boolean().default(false) }),
]);

export type EntryContent = z.output<typeof entryContent>;

export const entryParam = z.object({
  entryId: z.string().min(1).max(64),
});

// Optional client-chosen id, so an entry added offline keeps its identity
export const createEntryBody = z.intersection(entryContent, z.object({ id: z.uuid().optional() }));

// An edit sends the whole entry: its fields belong together (a network and its password)
export const updateEntryBody = entryContent;

export const acknowledgeDepartureBody = z.object({
  leftAt: z.iso
    .datetime({ offset: true, message: "Use a time like 2026-11-01T13:42:14Z." })
    .transform((value) => Temporal.Instant.from(value)),
});

export type CreateEntryInput = z.output<typeof createEntryBody>;

/** One line of an entry as any app can show it, whatever its kind */
export const entryLine = z.object({
  label: z.string(),
  value: z.string(),
  sensitive: z.boolean(),
});

export type EntryLine = z.infer<typeof entryLine>;

const entryMeta = z.object({
  id: z.string(),
  title: z.string(),
  lines: z.array(entryLine),
  // Null once the person who changed it last deleted their account
  updatedBy: z.string().nullable(),
  updatedAt: instantSchema,
  createdAt: instantSchema,
});

export const entrySchema = z.intersection(entryMeta, entryContent);

export type Entry = z.infer<typeof entrySchema>;

/** People who left the household since its members last dealt with it */
export type Departure = { names: string[]; leftAt: Temporal.Instant };
