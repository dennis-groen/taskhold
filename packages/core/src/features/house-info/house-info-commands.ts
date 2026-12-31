import type { QueryClient } from "@tanstack/react-query";

import { startChange } from "../../lib/offline-changes.ts";
import { platform } from "../../lib/platform.ts";

import type { Entry, EntryContent, HouseInfo } from "./house-info.api.ts";
import { houseInfoChanges } from "./house-info.changes.ts";
import { houseInfoQuery } from "./house-info.queries.ts";

export type HouseInfoCommands = {
  add: (content: EntryContent) => void;
  save: (id: string, content: EntryContent) => void;
  remove: (id: string) => void;
  leaveAsIs: () => void;
};

export function houseInfoCommands(queryClient: QueryClient, viewerId: string): HouseInfoCommands {
  const info = (): HouseInfo | undefined => queryClient.getQueryData(houseInfoQuery().queryKey);
  const find = (id: string) => info()?.entries.find((entry) => entry.id === id);

  return {
    add: (content) =>
      startChange(queryClient, houseInfoChanges.add, {
        id: platform().newId(),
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
      startChange(queryClient, houseInfoChanges.remove, id, { message: `${entry.title} deleted` });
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
