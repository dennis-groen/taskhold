import { describe, expect, it } from "vitest";

import { switchOutcome } from "./new-version.ts";

describe("how a switch by hand went, after its reload", () => {
  it("switched when the page now runs another build", () => {
    expect(switchOutcome("2026-12-08T10:00:00Z", "2026-12-08T11:00:00Z")).toBe("switched");
  });

  it("didn't when the reload came back to the build it left", () => {
    expect(switchOutcome("2026-12-08T10:00:00Z", "2026-12-08T10:00:00Z")).toBe("same");
  });
});
