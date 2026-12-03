import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { encryption } from "./encryption.ts";

const key = randomBytes(32);
const { seal, unseal } = encryption(key);

describe("encryption", () => {
  it("gives back what was sealed, for the same context", () => {
    const sealed = seal("kettle-on-42 ☕", "entry:1");
    expect(unseal(sealed, "entry:1")).toBe("kettle-on-42 ☕");
  });

  it("never shows the plain text, and seals the same text differently each time", () => {
    const first = seal("kettle-on-42", "entry:1");
    const second = seal("kettle-on-42", "entry:1");
    expect(first).not.toContain("kettle");
    expect(first).not.toBe(second);
  });

  it("refuses a sealed value moved to another context", () => {
    const sealed = seal("4471", "household-a:entry-1");
    expect(() => unseal(sealed, "household-b:entry-1")).toThrow();
  });

  it("refuses a sealed value that was changed", () => {
    const sealed = seal("4471", "entry:1");
    const [version, keyId, encoded = ""] = sealed.split(".");
    const payload = Buffer.from(encoded, "base64url");
    payload[14] = (payload[14] ?? 0) ^ 1; // a bit of the ciphertext
    const changed = [version, keyId, payload.toString("base64url")].join(".");
    expect(() => unseal(changed, "entry:1")).toThrow();
  });

  it("says so when a value was sealed with another key", () => {
    const sealed = encryption(randomBytes(32)).seal("4471", "entry:1");
    expect(() => unseal(sealed, "entry:1")).toThrow(/another key/);
  });

  it("only takes a 32-byte key", () => {
    expect(() => encryption(randomBytes(16))).toThrow(/32 bytes/);
  });
});
