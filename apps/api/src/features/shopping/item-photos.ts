// Part of the shopping service: the rules for item photos, on the scope of the write the service
// opens. A photo belongs to one item of a household's list; only members see it, and another
// household's reads as missing. Uploading stores and links it in one write, so a dropped connection
// never leaves half of it. Taking it off an item only unlinks it: Undo links it again, and the sweep
// deletes it a while later (docs/proposals/item-photos.md).
import { createOnce } from "../../lib/create-once.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as householdsService from "../households/households.service.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import { withoutMetadata } from "./photo-bytes.ts";
import * as photosRepo from "./shopping-photos.repo.ts";
import * as shoppingRepo from "./shopping.repo.ts";
import {
  itemNotFound,
  listNotFound,
  photoIdTaken,
  photoLimitReached,
  photoNotAnImage,
  photoNotFound,
  photoItemGone,
  photoTooLarge,
} from "./shopping.errors.ts";
import type { ShoppingItem } from "./shopping.schema.ts";

/** The most a photo may be; the app shrinks them to about 150 KB first */
export const MAX_PHOTO_BYTES = 512 * 1024;
// What a household may keep in photos (about 170), and a demo's, which is deleted after a day
const MAX_HOUSEHOLD_PHOTO_BYTES = 25 * 1024 * 1024;
const MAX_DEMO_PHOTO_BYTES = 3 * 1024 * 1024;
// How long a photo taken off an item is kept, so Undo can put it back
const KEPT_AFTER_UNLINK = Temporal.Duration.from({ minutes: 10 });

type ItemRef = { listId: string; itemId: string };
export type PhotoRef = ItemRef & { photoId: string };
/** What was sent: the photo's bytes, and whether it's a demo visitor's */
export type Upload = { bytes: Uint8Array; demo: boolean };
type Photo = NonNullable<ReturnType<typeof withoutMetadata>>;

/** The photo as it's kept: a JPEG or WebP, small enough, without its metadata */
export function photoFrom(upload: Upload): Photo {
  annotate("shopping", { photo_bytes: upload.bytes.length });
  if (upload.bytes.length > MAX_PHOTO_BYTES) throw photoTooLarge();
  const photo = withoutMetadata(upload.bytes);
  if (!photo) throw photoNotAnImage();
  return photo;
}

/**
 * Stores the photo and puts it on the item, in place of any it had. Sending it again (a retry, an
 * upload that waited offline) links the same photo and answers the same. Returns the item.
 */
export async function addItemPhoto(
  scope: HouseholdScope,
  userId: string,
  ref: PhotoRef,
  { photo, demo }: { photo: Photo; demo: boolean },
): Promise<ShoppingItem> {
  const { photoId } = ref;
  annotate("shopping", { item_id: ref.itemId, photo_id: photoId });
  const { householdId, tx } = scope;
  const item = await itemIn(scope, ref);
  await photosRepo.holdPhotos(householdId, tx);
  const cap = demo ? MAX_DEMO_PHOTO_BYTES : MAX_HOUSEHOLD_PHOTO_BYTES;
  const { created } = await createOnce({
    find: () => photosRepo.findPhoto({ householdId, photoId }, tx),
    check: async () => {
      const kept = await photosRepo.photoBytesOf(householdId, tx);
      if (kept + photo.bytes.length > cap) throw photoLimitReached();
    },
    insert: () =>
      photosRepo.insertPhoto(
        { id: photoId, householdId, addedById: userId, type: photo.type, bytes: photo.bytes },
        tx,
      ),
    taken: photoIdTaken,
  });
  if (!created) annotate("shopping", { retried: true });
  // The same id sent for another item: the photo stays where it is
  if (await photosRepo.photoInUseElsewhere(photoId, item, tx)) throw photoIdTaken();
  await photosRepo.setItemPhoto(item, photoId, tx);
  scope.changed();
  return readItem(item, tx);
}

/**
 * Points an item at a photo the household still keeps (Undo of Remove photo), or at none for null.
 * For the item edit, inside its write.
 */
export async function setItemPhoto(
  scope: HouseholdScope,
  item: ItemRef,
  photoId: string | null,
): Promise<void> {
  annotate("shopping", { photo_id: photoId });
  if (photoId !== null) {
    const kept = await photosRepo.findPhoto({ householdId: scope.householdId, photoId }, scope.tx);
    if (!kept || (await photosRepo.photoInUseElsewhere(photoId, item, scope.tx))) {
      throw photoNotFound();
    }
  }
  if (!(await photosRepo.setItemPhoto(item, photoId, scope.tx))) throw itemNotFound();
}

/**
 * Puts a photo back on an item added again with its id (Undo of a removed or cleared item), when
 * the household still keeps it. One swept meanwhile leaves the item without it, rather than
 * failing to bring the item back.
 */
export async function restoreItemPhoto(
  scope: HouseholdScope,
  item: ItemRef,
  photoId: string,
): Promise<void> {
  const kept = await photosRepo.findPhoto({ householdId: scope.householdId, photoId }, scope.tx);
  const free = kept && !(await photosRepo.photoInUseElsewhere(photoId, item, scope.tx));
  annotate("shopping", { photo_id: photoId, photo_restored: Boolean(free) });
  if (free) await photosRepo.setItemPhoto(item, photoId, scope.tx);
}

/** A photo of the viewer's household: its type and bytes */
export async function getPhoto(
  userId: string,
  photoId: string,
): Promise<{ type: string; bytes: Uint8Array<ArrayBuffer> }> {
  annotate("shopping", { photo_id: photoId });
  const household = await householdsService.getMembershipOf(userId);
  const photo = await photosRepo.readPhoto({ householdId: household.id, photoId });
  if (!photo) throw photoNotFound();
  annotate("shopping", { photo_bytes: photo.bytes.length });
  return photo;
}

/**
 * Deletes photos taken off their items more than KEPT_AFTER_UNLINK before `now`, and those whose
 * list was deleted. Runs every few minutes (shopping.scheduler.ts).
 */
export function sweepPhotos(now: Temporal.Instant): Promise<{ count: number; bytes: number }> {
  return photosRepo.sweepPhotos(now.subtract(KEPT_AFTER_UNLINK));
}

/** The household's item, inside a write */
async function itemIn(scope: HouseholdScope, ref: ItemRef): Promise<ItemRef> {
  annotate("shopping", { list_id: ref.listId });
  const list = await shoppingRepo.findList(
    { householdId: scope.householdId, listId: ref.listId },
    scope.tx,
  );
  if (!list) throw listNotFound();
  const item = { listId: list.id, itemId: ref.itemId };
  if (!(await shoppingRepo.findItem(item, scope.tx))) throw photoItemGone();
  return item;
}

async function readItem(ref: ItemRef, tx: HouseholdScope["tx"]): Promise<ShoppingItem> {
  const item = await shoppingRepo.findItem(ref, tx);
  if (!item) throw itemNotFound();
  return { ...item, checked: item.checkedAt !== null };
}
