import { describe, expect, it } from "vitest";

import { clearsHistory } from "./chore-draft.ts";

const SATURDAYS = { kind: "fixed" as const, unit: "week" as const, every: 1, days: [6] };

describe("the warning that saving clears a chore's history", () => {
  const lastCompletion = {
    id: "c",
    completedBy: null,
    completedOn: "2026-11-20",
    skipped: false,
    createdAt: "2026-11-20T08:00:00Z",
  };
  const repeat = { kind: "rolling", every: 1, unit: "week" } as const;

  it("shows only when a repeating chore with a history becomes a one-off", () => {
    expect(clearsHistory({ repeat, lastCompletion }, null)).toBe(true);
    expect(clearsHistory({ repeat, lastCompletion }, SATURDAYS)).toBe(false);
    expect(clearsHistory({ repeat, lastCompletion: null }, null)).toBe(false);
    // A one-off keeps its history when it's changed
    expect(clearsHistory({ repeat: null, lastCompletion }, null)).toBe(false);
  });
});
