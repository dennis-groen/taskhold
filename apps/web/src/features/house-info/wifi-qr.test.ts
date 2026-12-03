import { describe, expect, it } from "vitest";

import { wifiPayload } from "./wifi-qr.ts";

describe("what a Wi-Fi QR code says", () => {
  it("uses the format phone cameras join from", () => {
    expect(wifiPayload({ network: "Fernhill", password: "kettle-on-42", security: "WPA" })).toBe(
      "WIFI:T:WPA;S:Fernhill;P:kettle-on-42;;",
    );
  });

  it("escapes the characters that would end a field early", () => {
    expect(wifiPayload({ network: 'Flat "3"; top', password: "a\\b:c,d;", security: "WEP" })).toBe(
      String.raw`WIFI:T:WEP;S:Flat \"3\"\; top;P:a\\b\:c\,d\;;;`,
    );
  });

  it("leaves the password out of an open network", () => {
    expect(wifiPayload({ network: "Guest", password: "", security: "nopass" })).toBe(
      "WIFI:T:nopass;S:Guest;;",
    );
  });
});
