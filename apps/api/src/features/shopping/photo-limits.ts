// What the API keeps of item photos, which the web app follows too (@taskhold/api/photo-limits):
// how large one may be, and how long one taken off its item is kept for Undo. The web app bundles
// this file, so it holds plain numbers only.

/** The most a photo may be; the app shrinks them to about 150 KB first */
export const MAX_PHOTO_BYTES = 512 * 1024;

/** How long a photo taken off its item (removed, replaced, its item deleted) is kept, for Undo */
export const KEPT_AFTER_UNLINK_MINUTES = 10;
