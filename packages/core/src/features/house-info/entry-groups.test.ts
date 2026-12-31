import { describe, expect, it } from "vitest";

import type { Entry } from "./house-info.api.ts";
import { groupEntries } from "./entry-groups.ts";

const base = {
  sensitive: false,
  lines: [],
  updatedBy: null,
  updatedAt: "2026-11-01T10:00:00Z",
  createdAt: "2026-11-01T10:00:00Z",
};

function entry(id: string, kind: string, title: string): Entry {
  const known: Entry = { ...base, id, kind: "code", title, fields: { label: title, code: "1" } };
  return Object.assign(known, { kind, fields: {} });
}

describe("grouping House info", () => {
  it("puts kinds this app doesn't know at the end, under Other", () => {
    const groups = groupEntries([entry("1", "bins", "Bin day"), entry("2", "wifi", "Fernhill")]);

    expect(groups.map((group) => group.heading)).toEqual(["Wi-Fi", "Other"]);
    expect(groups[1]?.known).toBe(false);
  });
});
