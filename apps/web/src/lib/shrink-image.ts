import { MAX_PHOTO_BYTES } from "@taskhold/api/photo-limits";

export const LONGEST_SIDE = 1280;
export const AIM_BYTES = 150 * 1024;
export const MOST_BYTES = MAX_PHOTO_BYTES;
export const QUALITIES = [0.8, 0.7, 0.6, 0.5, 0.4] as const;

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

// https://bugs.webkit.org/show_bug.cgi?id=250476
async function decode(photo: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(photo, { imageOrientation: "from-image" });
  } catch {
    return createImageBitmap(photo).catch(() => {
      throw new UnreadablePhoto();
    });
  }
}

// https://bugs.webkit.org/show_bug.cgi?id=226950
async function encodes(canvas: HTMLCanvasElement, type: string): Promise<boolean> {
  const probe = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.1));
  return probe?.type === type;
}
