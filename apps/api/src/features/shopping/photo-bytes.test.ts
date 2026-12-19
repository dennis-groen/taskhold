import { describe, expect, it } from "vitest";

import { photoTypeOf, withoutMetadata } from "./photo-bytes.ts";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string" ? Array.from(part, (c) => c.charCodeAt(0)) : part,
    ),
  );

/** A JPEG segment: marker, then a two-byte length that counts itself */
const segment = (marker: number, data: number[] | string) => {
  const body = bytes(data);
  return [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
};

const jfif = segment(0xe0, "JFIF\0\x01\x01");
const exif = segment(0xe1, "Exif\0\0GPS 52.37N 4.89E");
const xmp = segment(0xe1, "http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>");
const icc = segment(0xe2, "ICC_PROFILE\0\x01\x01colours");
const mpf = segment(0xe2, "MPF\0second image");
const comment = segment(0xfe, "taken at home");
const quant = segment(0xdb, [0, 1, 2, 3]);
const scan = [...segment(0xda, [1, 2, 3]), 0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9];

const jpeg = (...segments: number[][]) => bytes([0xff, 0xd8], ...segments);

/** A WebP chunk, little-endian size, padded to even */
const chunk = (fourcc: string, data: number[]) => [
  ...bytes(fourcc),
  data.length & 0xff,
  (data.length >> 8) & 0xff,
  0,
  0,
  ...data,
  ...(data.length % 2 ? [0] : []),
];

const webp = (...chunks: number[][]) => {
  const body = chunks.flat();
  const size = body.length + 4;
  return bytes("RIFF", [size & 0xff, (size >> 8) & 0xff, 0, 0], "WEBP", body);
};

describe("photo bytes", () => {
  it("knows a JPEG and a WebP by their first bytes, and nothing else", () => {
    expect(photoTypeOf(jpeg(jfif, scan))).toBe("image/jpeg");
    expect(photoTypeOf(webp(chunk("VP8 ", [1, 2])))).toBe("image/webp");
    expect(photoTypeOf(bytes("\x89PNG\r\n"))).toBeNull();
    expect(photoTypeOf(bytes("<svg onload=alert(1)>"))).toBeNull();
    expect(withoutMetadata(bytes("GIF89a"))).toBeNull();
  });

  it("drops EXIF, XMP, comments and second images from a JPEG, and keeps the image as it was", () => {
    const stripped = withoutMetadata(jpeg(jfif, exif, xmp, icc, mpf, comment, quant, scan));
    expect(stripped).toEqual({ type: "image/jpeg", bytes: jpeg(jfif, icc, quant, scan) });
  });

  it("leaves a JPEG without metadata as it is", () => {
    const plain = jpeg(jfif, quant, scan);
    expect(withoutMetadata(plain)?.bytes).toEqual(plain);
  });

  it("refuses a JPEG whose segments run past its end", () => {
    const broken = jpeg(jfif, [0xff, 0xe1, 0x40, 0x00, 1, 2, 3]);
    expect(withoutMetadata(broken)).toBeNull();
    expect(withoutMetadata(jpeg(jfif))).toBeNull();
  });

  it("drops EXIF and XMP chunks from a WebP, clears their flags and fixes its size", () => {
    const flags = 0x08 | 0x04 | 0x10;
    const original = webp(
      chunk("VP8X", [flags, 0, 0, 0, 9, 9, 9, 9, 9, 9]),
      chunk("VP8 ", [1, 2, 3]),
      chunk("EXIF", [7, 7, 7, 7]),
      chunk("XMP ", [8, 8, 8]),
    );
    expect(withoutMetadata(original)).toEqual({
      type: "image/webp",
      bytes: webp(chunk("VP8X", [0x10, 0, 0, 0, 9, 9, 9, 9, 9, 9]), chunk("VP8 ", [1, 2, 3])),
    });
  });

  it("refuses a WebP whose chunks run past its end", () => {
    const broken = bytes("RIFF", [20, 0, 0, 0], "WEBP", "VP8 ", [99, 0, 0, 0], [1, 2]);
    expect(withoutMetadata(broken)).toBeNull();
  });
});
