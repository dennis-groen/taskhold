import { describe, expect, it } from "vitest";

import { isDatabaseDown } from "./pg-errors.ts";

const withCode = (code: string) => Object.assign(new Error("failed"), { code });

describe("isDatabaseDown", () => {
  it.each(["ECONNREFUSED", "ECONNRESET", "08006", "57P01", "57P03", "53300"])(
    "is true for %s, however it's wrapped",
    (code) => {
      const drizzle = new Error("Failed query", { cause: withCode(code) });
      expect(isDatabaseDown(new Error("Failed to get session", { cause: drizzle }))).toBe(true);
    },
  );

  it("is true for the pool's own errors, which have no code", () => {
    expect(isDatabaseDown(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(isDatabaseDown(new Error("timeout exceeded when trying to connect"))).toBe(true);
  });

  it.each(["23505", "22P02", "57014"])("is false for %s, which a retry may meet again", (code) => {
    expect(isDatabaseDown(new Error("Failed query", { cause: withCode(code) }))).toBe(false);
  });

  it("is false for other errors, and for a cause that leads back to itself", () => {
    const loop = new Error("loop");
    loop.cause = loop;
    expect(isDatabaseDown(loop)).toBe(false);
    expect(isDatabaseDown("Connection terminated")).toBe(false);
  });
});
