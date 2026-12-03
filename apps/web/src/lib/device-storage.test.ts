import { afterEach, describe, expect, it, vi } from "vitest";

import { readStorage, removeStorage, writeStorage } from "./device-storage.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("device-storage", () => {
  it("returns null or false without throwing when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    vi.stubGlobal("localStorage", blocked);

    expect(readStorage("k")).toBeNull();
    expect(writeStorage("k", "v")).toBe(false);
    expect(() => removeStorage("k")).not.toThrow();
  });
});
