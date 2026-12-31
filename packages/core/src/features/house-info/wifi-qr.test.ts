import { describe, expect, it } from "vitest";

import { wifiPayload } from "./wifi-qr.ts";

describe("what a Wi-Fi QR code says", () => {
  it("escapes the characters that would end a field early", () => {
    expect(wifiPayload({ network: 'Flat "3"; top', password: "a\\b:c,d;", security: "WEP" })).toBe(
      String.raw`WIFI:T:WEP;S:Flat \"3\"\; top;P:a\\b\:c\,d\;;;`,
    );
  });
});
