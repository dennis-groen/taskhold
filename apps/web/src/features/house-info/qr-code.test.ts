import { describe, expect, it } from "vitest";

import { qrModules } from "./qr-code.ts";

// The 15 format bits for error correction level M with masks 0 to 7, from the QR code standard's
// table (ISO/IEC 18004, annex C)
const FORMAT_M = [
  "101010000010010",
  "101000100100101",
  "101111001111100",
  "101101101001011",
  "100010111111001",
  "100000011001110",
  "100111110010111",
  "100101010100000",
];

/** The format bits as drawn beside the top-left finder, most significant first */
function formatBits(modules: boolean[][]): string {
  const at = (x: number, y: number) => (modules[y]?.[x] ? "1" : "0");
  const bits = [
    ...[0, 1, 2, 3, 4, 5, 7, 8].map((y) => at(8, y)),
    ...[7, 5, 4, 3, 2, 1, 0].map((x) => at(x, 8)),
  ];
  // Bit 0 is drawn first, so the string reads least significant first: reverse it
  return bits.toReversed().join("");
}

describe("QR codes", () => {
  it("fits a short text in a small code (version 2), with a finder pattern in three corners", () => {
    const modules = qrModules("WIFI:T:WPA;S:Home;P:pass;;");
    expect(modules).toHaveLength(25);

    const row = (y: number, from: number) =>
      Array.from({ length: 7 }, (_, x) => (modules[y]?.[from + x] ? 1 : 0)).join("");
    for (const from of [0, 25 - 7]) {
      expect([0, 1, 2, 3, 4, 5, 6].map((y) => row(y, from))).toEqual([
        "1111111",
        "1000001",
        "1011101",
        "1011101",
        "1011101",
        "1000001",
        "1111111",
      ]);
    }
    expect(row(25 - 7, 0)).toBe("1111111");
  });

  it("says it uses error correction level M, with one of the eight masks", () => {
    expect(FORMAT_M).toContain(formatBits(qrModules("WIFI:T:WPA;S:Fernhill;P:kettle-on-42;;")));
  });

  it("grows to fit the longest Wi-Fi entry", () => {
    const long = `WIFI:T:WPA;S:${"n".repeat(60)};P:${"\\;".repeat(200)};;`;
    const modules = qrModules(long);
    expect(modules.length).toBeGreaterThan(25);
    expect((modules.length - 17) % 4).toBe(0);
  });
});
