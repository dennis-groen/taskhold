// What a photo's bytes are, and the same photo without what it says about where and when it was
// taken. The app re-encodes photos before uploading, which drops EXIF already; this makes sure a
// photo that came another way carries no location either. Only JPEG and WebP are kept: they're what
// a browser's canvas encodes.

export type PhotoType = "image/jpeg" | "image/webp";

/** The photo's type by its first bytes (a request's Content-Type isn't trusted), or null */
export function photoTypeOf(bytes: Uint8Array): PhotoType | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  return null;
}

/**
 * The photo without its metadata: EXIF (location, camera, time), XMP, IPTC and comments. Null when
 * it isn't a JPEG or WebP, or its structure doesn't hold together.
 */
export function withoutMetadata(bytes: Uint8Array): { type: PhotoType; bytes: Uint8Array } | null {
  const type = photoTypeOf(bytes);
  const stripped =
    type === "image/jpeg" ? jpegWithout(bytes) : type === "image/webp" ? webpWithout(bytes) : null;
  return type && stripped ? { type, bytes: stripped } : null;
}

// JPEG markers that stand alone, with no length after them: TEM and RST0–7
const STANDALONE = new Set([0x01, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7]);
const START_OF_SCAN = 0xda;
const APP0 = 0xe0;
const APP2 = 0xe2;
const COMMENT = 0xfe;

/**
 * Keeps every segment up to the image data except APP1–APP15 and comments, where cameras put EXIF,
 * XMP, IPTC and second images. JFIF (APP0) stays, and so does an ICC colour profile in APP2.
 */
function jpegWithout(bytes: Uint8Array): Uint8Array | null {
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  while (at < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === undefined) return null;
    // Fill bytes before a marker
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (STANDALONE.has(marker)) {
      kept.push(bytes.subarray(at, at + 2));
      at += 2;
      continue;
    }
    const length = ((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0);
    const end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    // From the image data on, everything stays as it is
    if (marker === START_OF_SCAN) {
      kept.push(bytes.subarray(at));
      return concat(kept);
    }
    if (!isMetadata(marker, bytes.subarray(at + 4, end))) kept.push(bytes.subarray(at, end));
    at = end;
  }
  return null;
}

function isMetadata(marker: number, data: Uint8Array): boolean {
  if (marker === APP2) return ascii(data, 0, 11) !== "ICC_PROFILE";
  return (marker > APP0 && marker <= 0xef) || marker === COMMENT;
}

// VP8X's flags for the EXIF and XMP chunks
const EXIF_FLAG = 0x08;
const XMP_FLAG = 0x04;

/** Keeps every chunk but EXIF and XMP, and clears VP8X's flags for them */
function webpWithout(bytes: Uint8Array): Uint8Array | null {
  const kept: Uint8Array[] = [];
  let at = 12;
  while (at < bytes.length) {
    if (at + 8 > bytes.length) return null;
    const fourcc = ascii(bytes, at, at + 4);
    const size = new DataView(bytes.buffer, bytes.byteOffset + at + 4, 4).getUint32(0, true);
    // Chunks are padded to an even size
    const end = at + 8 + size + (size % 2);
    if (end > bytes.length) return null;
    if (fourcc === "VP8X") {
      const chunk = bytes.slice(at, end);
      chunk[8] = (chunk[8] ?? 0) & ~(EXIF_FLAG | XMP_FLAG);
      kept.push(chunk);
    } else if (fourcc !== "EXIF" && fourcc !== "XMP ") {
      kept.push(bytes.subarray(at, end));
    }
    at = end;
  }
  const body = concat(kept);
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 12));
  new DataView(header.buffer).setUint32(4, body.length + 4, true);
  return concat([header, body]);
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.subarray(start, end));
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
