import { noTransaction } from "../../db/db.ts";
import { createOnce } from "../../lib/create-once.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as householdsService from "../households/households.service.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import { withoutMetadata } from "./photo-bytes.ts";
import { KEPT_AFTER_UNLINK_MINUTES, MAX_PHOTO_BYTES } from "./photo-limits.ts";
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

const MAX_HOUSEHOLD_PHOTO_BYTES = 25 * 1024 * 1024;
const MAX_DEMO_PHOTO_BYTES = 3 * 1024 * 1024;
const KEPT_AFTER_UNLINK = Temporal.Duration.from({ minutes: KEPT_AFTER_UNLINK_MINUTES });

type ItemRef = { listId: string; itemId: string };
export type ItemPhotoRef = ItemRef & { photoId: string };
export type Upload = { bytes: Uint8Array; demo: boolean };
type Photo = NonNullable<ReturnType<typeof withoutMetadata>>;

export function photoFrom(upload: Upload): Photo {
  annotate("shopping", { photo_bytes: upload.bytes.length });
  if (upload.bytes.length > MAX_PHOTO_BYTES) throw photoTooLarge();
  const photo = withoutMetadata(upload.bytes);
  if (!photo) throw photoNotAnImage();
  return photo;
}

export async function addItemPhoto(
  scope: HouseholdScope,
  userId: string,
  ref: ItemPhotoRef,
  { photo, demo }: { photo: Photo; demo: boolean },
): Promise<ShoppingItem> {
  const { photoId } = ref;
  annotate("shopping", { item_id: ref.itemId, photo_id: photoId });
  const { householdId, tx } = scope;
  const item = await itemIn(scope, ref);
  const cap = demo ? MAX_DEMO_PHOTO_BYTES : MAX_HOUSEHOLD_PHOTO_BYTES;
  const { created } = await createOnce({
    hold: () => photosRepo.holdPhotos(householdId, tx),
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
  if (await photosRepo.photoInUseElsewhere(photoId, item, tx)) throw photoIdTaken();
  await photosRepo.setItemPhoto(item, photoId, tx);
  scope.changed();
  return readItem(item, tx);
}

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

export async function getPhoto(
  userId: string,
  photoId: string,
): Promise<{ type: string; bytes: Uint8Array<ArrayBuffer> }> {
  annotate("shopping", { photo_id: photoId });
  const household = await householdsService.getMembershipOf(userId);
  const photo = await photosRepo.readPhoto({ householdId: household.id, photoId }, noTransaction);
  if (!photo) throw photoNotFound();
  annotate("shopping", { photo_bytes: photo.bytes.length });
  return photo;
}

export function sweepPhotos(now: Temporal.Instant): Promise<{ count: number; bytes: number }> {
  return photosRepo.sweepPhotos(now.subtract(KEPT_AFTER_UNLINK), noTransaction);
}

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
  return shoppingRepo.asShownItem(item);
}
