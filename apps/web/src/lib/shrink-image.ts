// Makes a photo small enough to upload over a shop's one bar of signal: its longest side at most
// 1280px, encoded as WebP (JPEG where the browser can't, as Safari can't), stepping the quality down
// until it's under about 150 KB. Drawing it on a canvas keeps only the pixels, so its EXIF goes,
// location included.

import { MAX_PHOTO_BYTES } from "@taskhold/api/photo-limits";

/** The longest side a photo is drawn at */
export const LONGEST_SIDE = 1280;
/** What a shrunk photo aims for */
export const AIM_BYTES = 150 * 1024;
/** The most the API keeps; a photo that can't get under it is refused */
export const MOST_BYTES = MAX_PHOTO_BYTES;
/** The qualities tried, best first, until one is small enough */
export const QUALITIES = [0.8, 0.7, 0.6, 0.5, 0.4] as const;

/** The size to draw a `width` × `height` photo at: as it is when it's small, else scaled down */
export function fitWithin(
  width: number,
  height: number,
  longest = LONGEST_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, longest / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Encodes at each quality in turn until one comes in under AIM_BYTES; the smallest otherwise, as
 * long as it's under MOST_BYTES. Null when even that's too big.
 */
export async function smallEnough(
  encode: (quality: number) => Promise<Blob | null>,
): Promise<Blob | null> {
  let smallest: Blob | null = null;
  for (const quality of QUALITIES) {
    const blob = await encode(quality);
    if (!blob) continue;
    if (blob.size <= AIM_BYTES) return blob;
    if (!smallest || blob.size < smallest.size) smallest = blob;
  }
  return smallest && smallest.size <= MOST_BYTES ? smallest : null;
}

export class UnreadablePhoto extends Error {
  constructor() {
    super("Couldn't read that photo");
    this.name = "UnreadablePhoto";
  }
}

/**
 * The photo, shrunk and re-encoded. Throws UnreadablePhoto when the browser can't decode it (a
 * HEIC file on a computer that doesn't read HEIC) or it can't be made small enough.
 */
export async function shrinkImage(photo: Blob): Promise<Blob> {
  const bitmap = await decode(photo);
  const size = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new UnreadablePhoto();
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();

  const type = (await encodes(canvas, "image/webp")) ? "image/webp" : "image/jpeg";
  const shrunk = await smallEnough(
    (quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality)),
  );
  if (!shrunk) throw new UnreadablePhoto();
  return shrunk;
}

/**
 * The photo's pixels, turned the way the camera held it. Older engines (iOS Safari before 16.4)
 * reject the "from-image" option, which is their default anyway, so it's tried again without it.
 */
async function decode(photo: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(photo, { imageOrientation: "from-image" });
  } catch {
    return createImageBitmap(photo).catch(() => {
      throw new UnreadablePhoto();
    });
  }
}

/** Whether the browser encodes `type`; one that can't (Safari and WebP) hands back a PNG instead */
async function encodes(canvas: HTMLCanvasElement, type: string): Promise<boolean> {
  const probe = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.1));
  return probe?.type === type;
}
