import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import { encryption } from "./encryption.ts";

const key = randomBytes(32);
const { seal, unseal, sealBytes, unsealBytes } = encryption(key);

describe("encryption", () => {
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

  it("seals bytes so they open again only in their own context, and never with another key", () => {
    const photo = randomBytes(2000);
    const sealed = sealBytes(photo, "photo:1");
    expect(sealed.includes(photo.subarray(0, 32))).toBe(false);
    expect(unsealBytes(sealed, "photo:1").equals(photo)).toBe(true);
    expect(() => unsealBytes(sealed, "photo:2")).toThrow();
    expect(() => encryption(randomBytes(32)).unsealBytes(sealed, "photo:1")).toThrow(/another key/);
  });

  it("refuses sealed bytes that were changed", () => {
    const sealed = sealBytes(randomBytes(100), "photo:1");
    sealed[30] = (sealed[30] ?? 0) ^ 1;
    expect(() => unsealBytes(sealed, "photo:1")).toThrow();
  });
});
