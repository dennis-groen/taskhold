// Every change to the household's House info (see lib/offline-changes.ts). Everything a change
// needs travels in its variables, which are saved with it on the device; their shape is part of
// what a phone may still have waiting, so change it only with care.
import { entryLines } from "@taskhold/api/entry-lines";

import { defineChange } from "@/lib/offline-changes.ts";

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
import { m } from "@/paraglide/messages.js";

/** An entry as the app writes it: its id, what it says, and who wrote it */
export type EntryWrite = { id: string; content: EntryContent; by: string };

const theHouseInfo = () => houseInfoQuery().queryKey;

/** The entry as the API will return it, so it shows straight away, offline too */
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

/** What the entry says, without what the API adds to it */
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
  info?.entries.find((entry) => entry.id === id)?.title ?? m.house_info_an_entry();

// Brings deleted entries back with the same ids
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
  // The id comes from the app, so the API ignores a second copy
  add: defineChange("house-info", "add", {
    idempotent: true,
    ordered: true,
    send: ({ id, content }: EntryWrite) => createEntry({ id, ...content }),
    target: theHouseInfo,
    describe: (write) => m.house_info_change_added({ title: written(write).title }),
    apply: (info, write) => ({ ...info, entries: [...info.entries, written(write)] }),
  }),

  // Sends the whole entry, so sending it twice leaves the same
  edit: defineChange("house-info", "edit", {
    idempotent: true,
    ordered: true,
    send: ({ id, content }: EntryWrite) => updateEntry(id, content),
    target: theHouseInfo,
    describe: (write) => m.house_info_change_changed({ title: written(write).title }),
    apply: (info, write) => ({
      ...info,
      entries: info.entries.map((entry) =>
        entry.id === write.id ? written(write, entry.createdAt) : entry,
      ),
    }),
    failure: m.house_info_save_failed(),
  }),

  // Deleting one that's gone already does nothing, so it's safe to send twice
  remove: defineChange("house-info", "remove", {
    idempotent: true,
    ordered: true,
    send: (id: string) => deleteEntry(id),
    target: theHouseInfo,
    describe: (id, info) => m.house_info_change_deleted({ title: titleOf(id, info) }),
    apply: (info, id) => ({ ...info, entries: info.entries.filter((entry) => entry.id !== id) }),
    undo: {
      by: restore,
      vars: (id, before) => {
        const entry = before?.entries.find((candidate) => candidate.id === id);
        return entry ? [entry] : null;
      },
    },
  }),

  // "Leave as is" after someone left: covers everyone who left up to then, not anyone after
  leaveAsIs: defineChange("house-info", "leave-as-is", {
    idempotent: true,
    ordered: true,
    send: ({ leftAt }: { leftAt: string }) => acknowledgeDeparture(leftAt),
    target: theHouseInfo,
    describe: () => m.house_info_change_left_as_is(),
    apply: (info, { leftAt }) =>
      info.departure?.leftAt === leftAt ? { ...info, departure: null } : info,
  }),

  restore,
};
