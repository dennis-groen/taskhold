// Data access for item photos: the only place that reads or writes a photo's bytes, sealed under
// DATA_ENCRYPTION_KEY. Moving photos to object storage later changes this file and nothing above
// it (docs/adr/0008). Every query is scoped to a household, so another household's photo reads as
// missing.
import { and, eq, inArray, isNotNull, lt, notExists, sql, sum } from "drizzle-orm";

import { db, type Executor, type Transaction } from "../../db/db.ts";
import { sealBytes, unsealBytes } from "../../lib/encryption.ts";
import type { PhotoType } from "./photo-bytes.ts";
import { shoppingItem, shoppingList, shoppingPhoto } from "./shopping.table.ts";

type HouseholdPhoto = { householdId: string; photoId: string };
type ItemRef = { listId: string; itemId: string };

/** What a sealed photo is bound to, so a row copied to another household or id doesn't open */
const sealedFor = ({ householdId, photoId }: HouseholdPhoto) =>
  `shopping-photo:${householdId}:${photoId}`;

/** Uploads to one household take turns, since each checks the household's cap before it writes */
export async function holdPhotos(householdId: string, tx: Transaction): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`shopping-photos:${householdId}`}, 0))`,
  );
}

/** The photo, without its bytes, if the household has it */
export async function findPhoto(
  ref: HouseholdPhoto,
  executor: Executor = db,
): Promise<{ id: string; size: number } | null> {
  const rows = await executor
    .select({ id: shoppingPhoto.id, size: shoppingPhoto.size })
    .from(shoppingPhoto)
    .where(and(eq(shoppingPhoto.id, ref.photoId), eq(shoppingPhoto.householdId, ref.householdId)))
    .limit(1)
    // Held until the write commits, so the sweep can't delete it under a link being made
    .for("share");
  return rows[0] ?? null;
}

/** The photo's type and bytes, opened, if the household has it */
export async function readPhoto(
  ref: HouseholdPhoto,
  executor: Executor = db,
): Promise<{ type: string; bytes: Uint8Array<ArrayBuffer> } | null> {
  const rows = await executor
    .select({ type: shoppingPhoto.contentType, sealed: shoppingPhoto.sealed })
    .from(shoppingPhoto)
    .where(and(eq(shoppingPhoto.id, ref.photoId), eq(shoppingPhoto.householdId, ref.householdId)))
    .limit(1);
  const row = rows[0];
  return row ? { type: row.type, bytes: unsealBytes(row.sealed, sealedFor(ref)) } : null;
}

/** Every photo the household keeps, linked or waiting to be swept, in bytes */
export async function photoBytesOf(householdId: string, executor: Executor = db): Promise<number> {
  const rows = await executor
    .select({ total: sum(shoppingPhoto.size).mapWith(Number) })
    .from(shoppingPhoto)
    .where(eq(shoppingPhoto.householdId, householdId));
  return rows[0]?.total ?? 0;
}

/**
 * Stores a photo, sealed, not yet linked to an item. Returns false when a photo with that id
 * already exists, the household's (a retry) or another's.
 */
export async function insertPhoto(
  values: {
    id: string;
    householdId: string;
    addedById: string;
    type: PhotoType;
    bytes: Uint8Array;
  },
  executor: Executor = db,
): Promise<boolean> {
  const { id, householdId, addedById, type, bytes } = values;
  const rows = await executor
    .insert(shoppingPhoto)
    .values({
      id,
      householdId,
      addedById,
      contentType: type,
      size: bytes.length,
      sealed: sealBytes(bytes, sealedFor({ householdId, photoId: id })),
      unlinkedAt: Temporal.Now.instant(),
    })
    .onConflictDoNothing({ target: shoppingPhoto.id })
    .returning({ id: shoppingPhoto.id });
  return rows.length > 0;
}

/** Whether another item than this one points at the photo */
export async function photoInUseElsewhere(
  photoId: string,
  item: ItemRef,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .select({ id: shoppingItem.id })
    .from(shoppingItem)
    .where(and(eq(shoppingItem.photoId, photoId), sql`${shoppingItem.id} <> ${item.itemId}`))
    .limit(1);
  return rows.length > 0;
}

/**
 * Points the item at `photoId` (a photo the caller checked is the household's), or at nothing for
 * null. The photo it had before, if another, is unlinked. False when the list has no such item.
 */
export async function setItemPhoto(
  item: ItemRef,
  photoId: string | null,
  tx: Transaction,
): Promise<boolean> {
  const before = await tx
    .select({ photoId: shoppingItem.photoId })
    .from(shoppingItem)
    .where(and(eq(shoppingItem.id, item.itemId), eq(shoppingItem.listId, item.listId)))
    .for("update");
  const current = before[0];
  if (!current) return false;
  if (current.photoId === photoId) return true;
  if (current.photoId) await unlinkPhotos([current.photoId], tx);
  await tx
    .update(shoppingItem)
    .set({ photoId })
    .where(and(eq(shoppingItem.id, item.itemId), eq(shoppingItem.listId, item.listId)));
  if (photoId) {
    await tx.update(shoppingPhoto).set({ unlinkedAt: null }).where(eq(shoppingPhoto.id, photoId));
  }
  return true;
}

/** Marks photos as no longer on an item, from now: the sweep deletes them a while later */
export async function unlinkPhotos(
  photoIds: readonly (string | null)[],
  executor: Executor = db,
): Promise<void> {
  const ids = photoIds.filter((id) => id !== null);
  if (ids.length === 0) return;
  await executor
    .update(shoppingPhoto)
    .set({ unlinkedAt: Temporal.Now.instant() })
    .where(inArray(shoppingPhoto.id, ids));
}

/**
 * Marks the photos on a list's items as taken off, for a list about to be deleted (its items go by
 * cascade, which would leave the photos linked to nothing and never swept)
 */
export async function unlinkPhotosOfList(
  list: { householdId: string; listId: string },
  executor: Executor = db,
): Promise<void> {
  const onList = executor
    .select({ photoId: shoppingItem.photoId })
    .from(shoppingItem)
    .innerJoin(shoppingList, eq(shoppingList.id, shoppingItem.listId))
    .where(
      and(
        eq(shoppingItem.listId, list.listId),
        eq(shoppingList.householdId, list.householdId),
        isNotNull(shoppingItem.photoId),
      ),
    );
  await executor
    .update(shoppingPhoto)
    .set({ unlinkedAt: Temporal.Now.instant() })
    .where(inArray(shoppingPhoto.id, onList));
}

/**
 * Deletes photos taken off their items before `before`, when no item points at them. A linked photo
 * always has no `unlinked_at` (setItemPhoto clears it in the same write), so a link made while this
 * runs takes the row out of the match when it's checked again under its lock: a photo put back by
 * Undo is never swept from under it. Returns how many went, and their bytes.
 */
export async function sweepPhotos(
  before: Temporal.Instant,
  executor: Executor = db,
): Promise<{ count: number; bytes: number }> {
  const rows = await executor
    .delete(shoppingPhoto)
    .where(
      and(
        lt(shoppingPhoto.unlinkedAt, before),
        notExists(
          executor
            .select({ one: sql`1` })
            .from(shoppingItem)
            .where(eq(shoppingItem.photoId, shoppingPhoto.id)),
        ),
      ),
    )
    .returning({ size: shoppingPhoto.size });
  return { count: rows.length, bytes: rows.reduce((total, row) => total + row.size, 0) };
}
