import { describe, expect, it } from "vitest";

import { isMissingPageFile, shownCheck, switchOutcome } from "./new-version.ts";

describe("how a switch by hand went, after its reload", () => {
  it("switched when the page now runs another build", () => {
    expect(switchOutcome("2026-12-08T10:00:00Z", "2026-12-08T11:00:00Z")).toBe("switched");
  });

  it("didn't when the reload came back to the build it left", () => {
    expect(switchOutcome("2026-12-08T10:00:00Z", "2026-12-08T10:00:00Z")).toBe("same");
  });
});

describe("telling a missing page file from other errors", () => {
  it.each([
    "Failed to fetch dynamically imported module: https://example.com/assets/account-Dj5t9JGB.js",
    "error loading dynamically imported module: https://example.com/assets/account-Dj5t9JGB.js",
    "Importing a module script failed.",
  ])("knows a browser's words for it: %s", (message) => {
    expect(isMissingPageFile(new TypeError(message))).toBe(true);
  });

  it("leaves other errors alone", () => {
    expect(isMissingPageFile(new TypeError("Failed to fetch"))).toBe(false);
    expect(isMissingPageFile("Importing a module script failed.")).toBe(false);
  });
});

describe("what the version row says", () => {
  it("says a new version is ready before anyone checks, and after a check that is done", () => {
    expect(shownCheck(null, true)).toBe("waiting");
    expect(shownCheck("latest", true)).toBe("waiting");
    expect(shownCheck("switched", true)).toBe("waiting");
  });

  it("keeps saying what is going on, or what went wrong, while a new version is ready", () => {
    expect(shownCheck("checking", true)).toBe("checking");
    expect(shownCheck({ downloaded: 40 }, true)).toEqual({ downloaded: 40 });
    expect(shownCheck("switching", true)).toBe("switching");
    expect(shownCheck("failed", true)).toBe("failed");
    expect(shownCheck("same", true)).toBe("same");
  });

  it("says how the check went when nothing is ready", () => {
    expect(shownCheck(null, false)).toBeNull();
    expect(shownCheck("latest", false)).toBe("latest");
    expect(shownCheck("switched", false)).toBe("switched");
  });
});
