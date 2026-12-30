import { and, eq, inArray, isNotNull, lt, notExists, sql, sum } from "drizzle-orm";

import { db, type Executor, type Transaction } from "../../db/db.ts";
import { sealBytes, unsealBytes } from "../../lib/encryption.ts";
import type { PhotoType } from "./photo-bytes.ts";
import { shoppingItem, shoppingList, shoppingPhoto } from "./shopping.table.ts";

type HouseholdPhoto = { householdId: string; photoId: string };
type ItemRef = { listId: string; itemId: string };

const sealedFor = ({ householdId, photoId }: HouseholdPhoto) =>
  `shopping-photo:${householdId}:${photoId}`;

export async function holdPhotos(householdId: string, tx: Transaction): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`shopping-photos:${householdId}`}, 0))`,
  );
}

export async function findPhoto(
  ref: HouseholdPhoto,
  executor: Executor = db,
): Promise<{ id: string; size: number } | null> {
  const rows = await executor
    .select({ id: shoppingPhoto.id, size: shoppingPhoto.size })
    .from(shoppingPhoto)
    .where(and(eq(shoppingPhoto.id, ref.photoId), eq(shoppingPhoto.householdId, ref.householdId)))
    .limit(1)
    .for("share");
  return rows[0] ?? null;
}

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

export async function photoBytesOf(householdId: string, executor: Executor = db): Promise<number> {
  const rows = await executor
    .select({ total: sum(shoppingPhoto.size).mapWith(Number) })
    .from(shoppingPhoto)
    .where(eq(shoppingPhoto.householdId, householdId));
  return rows[0]?.total ?? 0;
}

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
