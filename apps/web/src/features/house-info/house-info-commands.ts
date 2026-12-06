// What each thing a person does to House info sends, and what the toast after it says. Each reads
// House info on the device, does nothing when there's nothing to act on, and runs the change
// (house-info.changes.ts). The hooks only hand it the QueryClient; components only show the outcome.
import type { QueryClient } from "@tanstack/react-query";

import { startChange } from "@/lib/offline-changes.ts";

import type { Entry, EntryContent, HouseInfo } from "./house-info.api.ts";
import { houseInfoChanges } from "./house-info.changes.ts";
import { houseInfoQuery } from "./house-info.queries.ts";
import { m } from "@/paraglide/messages.js";

export type HouseInfoCommands = {
  add: (content: EntryContent) => void;
  /** Sends the whole entry when anything in it changed, and nothing when nothing did */
  save: (id: string, content: EntryContent) => void;
  /** Deletes it, with Undo */
  remove: (id: string) => void;
  /** "Leave as is": ends the notice about who left, for everyone */
  leaveAsIs: () => void;
};

export function houseInfoCommands(queryClient: QueryClient, viewerId: string): HouseInfoCommands {
  const info = (): HouseInfo | undefined => queryClient.getQueryData(houseInfoQuery().queryKey);
  const find = (id: string) => info()?.entries.find((entry) => entry.id === id);

  return {
    add: (content) =>
      startChange(queryClient, houseInfoChanges.add, {
        id: crypto.randomUUID(),
        content,
        by: viewerId,
      }),
    save: (id, content) => {
      const entry = find(id);
      if (!entry || sameContent(entry, content)) return;
      startChange(queryClient, houseInfoChanges.edit, { id, content, by: viewerId });
    },
    remove: (id) => {
      const entry = find(id);
      if (!entry) return;
      startChange(queryClient, houseInfoChanges.remove, id, {
        message: m.house_info_deleted({ title: entry.title }),
      });
    },
    leaveAsIs: () => {
      const departure = info()?.departure;
      if (!departure) return;
      startChange(queryClient, houseInfoChanges.leaveAsIs, { leftAt: departure.leftAt });
    },
  };
}

function sameContent(entry: Entry, content: EntryContent): boolean {
  return (
    entry.kind === content.kind &&
    entry.sensitive === content.sensitive &&
    sameFields(entry.fields, content.fields)
  );
}

function sameFields(a: object, b: object): boolean {
  const left = Object.entries(a);
  const right = new Map(Object.entries(b));
  return left.length === right.size && left.every(([key, value]) => right.get(key) === value);
}
