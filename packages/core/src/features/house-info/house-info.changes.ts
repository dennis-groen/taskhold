import { entryLines } from "@taskhold/api/entry-lines";

import { defineChange } from "../../lib/offline-changes.ts";

import {
  acknowledgeDeparture,
  createEntry,
  deleteEntry,
  updateEntry,
  type Entry,
  type EntryContent,
  type HouseInfo,
} from "./house-info.api.ts";
import { houseInfoQuery } from "./house-info.queries.ts";

export type EntryWrite = { id: string; content: EntryContent; by: string };

const theHouseInfo = () => houseInfoQuery().queryKey;

function written({ id, content, by }: EntryWrite, createdAt?: string): Entry {
  const now = Temporal.Now.instant().toString();
  return {
    id,
    ...content,
    ...entryLines(content),
    updatedBy: by,
    updatedAt: now,
    createdAt: createdAt ?? now,
  };
}

export function contentOf(entry: EntryContent): EntryContent {
  switch (entry.kind) {
    case "wifi":
      return { kind: entry.kind, fields: entry.fields, sensitive: entry.sensitive };
    case "code":
      return { kind: entry.kind, fields: entry.fields, sensitive: entry.sensitive };
    case "contact":
      return { kind: entry.kind, fields: entry.fields, sensitive: entry.sensitive };
    case "note":
      return { kind: entry.kind, fields: entry.fields, sensitive: entry.sensitive };
  }
}

const titleOf = (id: string, info: HouseInfo | undefined) =>
  info?.entries.find((entry) => entry.id === id)?.title ?? "an entry";

const restore = defineChange("house-info", "restore", {
  idempotent: true,
  ordered: true,
  send: async (removed: Entry[]) => {
    for (const { id, ...entry } of removed) await createEntry({ id, ...contentOf(entry) });
  },
  target: theHouseInfo,
  apply: (info, removed) => ({ ...info, entries: [...info.entries, ...removed] }),
});

export const houseInfoChanges = {
  add: defineChange("house-info", "add", {
    idempotent: true,
    ordered: true,
    send: ({ id, content }: EntryWrite) => createEntry({ id, ...content }),
    target: theHouseInfo,
    describe: (write) => `Added ${written(write).title}`,
    apply: (info, write) => ({ ...info, entries: [...info.entries, written(write)] }),
  }),

  edit: defineChange("house-info", "edit", {
    idempotent: true,
    ordered: true,
    send: ({ id, content }: EntryWrite) => updateEntry(id, content),
    target: theHouseInfo,
    describe: (write) => `Changed ${written(write).title}`,
    apply: (info, write) => ({
      ...info,
      entries: info.entries.map((entry) =>
        entry.id === write.id ? written(write, entry.createdAt) : entry,
      ),
    }),
    failure: "Couldn't save the entry. Check your connection and try again.",
  }),

  remove: defineChange("house-info", "remove", {
    idempotent: true,
    ordered: true,
    send: (id: string) => deleteEntry(id),
    target: theHouseInfo,
    describe: (id, info) => `Deleted ${titleOf(id, info)}`,
    apply: (info, id) => ({ ...info, entries: info.entries.filter((entry) => entry.id !== id) }),
    undo: {
      by: restore,
      vars: (id, before) => {
        const entry = before?.entries.find((candidate) => candidate.id === id);
        return entry ? [entry] : null;
      },
    },
  }),

  leaveAsIs: defineChange("house-info", "leave-as-is", {
    idempotent: true,
    ordered: true,
    send: ({ leftAt }: { leftAt: string }) => acknowledgeDeparture(leftAt),
    target: theHouseInfo,
    describe: () => "Left the codes as they are",
    apply: (info, { leftAt }) =>
      info.departure?.leftAt === leftAt ? { ...info, departure: null } : info,
  }),

  restore,
};
