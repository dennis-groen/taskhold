import { describe, expect, it } from "vitest";

import { AIM_BYTES, MOST_BYTES, fitWithin, smallEnough } from "./shrink-image.ts";

const blobOf = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: "image/webp" });

describe("shrinking a photo", () => {
  it("draws its longest side at 1280px, keeping its shape, and leaves a small one as it is", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 960, height: 1280 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(12000, 3)).toEqual({ width: 1280, height: 1 });
  });

  it("stops at the first quality under the aim", async () => {
    const tried: number[] = [];
    const shrunk = await smallEnough(async (quality) => {
      tried.push(quality);
      return blobOf(quality > 0.65 ? AIM_BYTES * 2 : AIM_BYTES - 1);
    });
    expect(tried).toEqual([0.8, 0.7, 0.6]);
    expect(shrunk?.size).toBe(AIM_BYTES - 1);
  });

  it("settles for the smallest over the aim while the API still takes it, and gives up past that", async () => {
    const over = await smallEnough(async (quality) =>
      blobOf(AIM_BYTES + Math.round(quality * 1000)),
    );
    expect(over?.size).toBe(AIM_BYTES + 400);
    expect(await smallEnough(async () => blobOf(MOST_BYTES + 1))).toBeNull();
    expect(await smallEnough(async () => null)).toBeNull();
  });
});
