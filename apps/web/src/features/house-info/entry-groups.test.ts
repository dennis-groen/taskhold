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
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only kind and title matter here
  return { ...base, id, kind, title, fields: {} } as unknown as Entry;
}

describe("grouping House info", () => {
  it("puts kinds this app doesn't know at the end, under Other", () => {
    const groups = groupEntries([entry("1", "bins", "Bin day"), entry("2", "wifi", "Fernhill")]);

    expect(groups.map((group) => group.heading)).toEqual(["Wi-Fi", "Other"]);
    expect(groups[1]?.known).toBe(false);
  });
});
