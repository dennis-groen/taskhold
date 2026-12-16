import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vitest";

import { AppError, shouldReportError } from "./errors.ts";

describe("shouldReportError", () => {
  it("skips an AppError of any kind", () => {
    expect(
      shouldReportError(new AppError("unauthorized", "UNAUTHORIZED", "Sign in to continue.")),
    ).toBe(false);
    expect(
      shouldReportError(new AppError("unavailable", "REMINDERS_UNAVAILABLE", "Not set up.")),
    ).toBe(false);
  });

  it("skips a 4xx HTTPException and reports a 5xx one", () => {
    expect(shouldReportError(new HTTPException(400))).toBe(false);
    expect(shouldReportError(new HTTPException(500))).toBe(true);
  });

  it("reports an unexpected error", () => {
    expect(shouldReportError(new TypeError("boom"))).toBe(true);
    expect(shouldReportError(null)).toBe(true);
  });
});
