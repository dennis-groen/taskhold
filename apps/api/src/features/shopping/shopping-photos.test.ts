import { randomBytes, randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import { env } from "../../env.ts";
import { sealBytes } from "../../lib/encryption.ts";
import { readPhoto } from "./shopping-photos.repo.ts";
import { sweepPhotos } from "./shopping.service.ts";
import { shoppingPhoto } from "./shopping.table.ts";
import { errorCode, householdWith, json, signUp, type TestUser } from "../../../test/harness.ts";

/** A JPEG as far as the API can tell: SOI, JFIF, an EXIF segment with a location, scan data, EOI */
function jpeg(scanBytes = 2_000, { withExif = false } = {}): Uint8Array<ArrayBuffer> {
  const exif = [...Buffer.from("Exif\0\0GPS 52.37N")];
  const parts = [
    [0xff, 0xd8],
    [0xff, 0xe0, 0x00, 0x10, ...Buffer.from("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0],
    withExif ? [0xff, 0xe1, 0x00, exif.length + 2, ...exif] : [],
    [0xff, 0xda, 0x00, 0x04, 1, 2],
    [...randomBytes(scanBytes)],
    [0xff, 0xd9],
  ];
  return new Uint8Array(parts.flat());
}

async function itemOn(person: TestUser, name = "Outlet cover") {
  const { list } = await json(
    await person.api.shopping.lists.$post({ json: { name: "Hardware" } }),
    201,
  );
  const { item } = await json(
    await person.api.shopping.lists[":listId"].items.$post({
      param: { listId: list.id },
      json: { name },
    }),
    201,
  );
  return { listId: list.id, itemId: item.id };
}

type ItemRef = Awaited<ReturnType<typeof itemOn>>;

function upload(person: TestUser, ref: ItemRef, photoId: string, bytes: Uint8Array<ArrayBuffer>) {
  return person.api.shopping.lists[":listId"].items[":itemId"].photo[":photoId"].$put(
    { param: { ...ref, photoId } },
    // init replaces the client's headers, so the app's origin goes in again
    {
      init: {
        body: bytes,
        headers: { "content-type": "image/jpeg", origin, cookie: person.cookie },
      },
    },
  );
}

function photoOf(person: TestUser, photoId: string) {
  return person.api.shopping.photos[":photoId"].$get({ param: { photoId } });
}

async function itemsOf(person: TestUser, listId: string) {
  const list = await person.api.shopping.lists[":listId"].$get({ param: { listId } });
  return (await json(list, 200)).list.items;
}

function edit(person: TestUser, ref: ItemRef, changes: { photoId?: string | null; name?: string }) {
  return person.api.shopping.lists[":listId"].items[":itemId"].$patch({
    param: ref,
    json: changes,
  });
}

async function photoRow(photoId: string) {
  return (await db.select().from(shoppingPhoto).where(eq(shoppingPhoto.id, photoId)))[0];
}

const origin = new URL(env.BETTER_AUTH_URL).origin;

const inMinutes = (minutes: number) => Temporal.Now.instant().add({ minutes });

describe("item photos", () => {
  it("go on the item for the whole household, and come back byte for byte, kept for good", async () => {
    const owner = await signUp();
    const member = await signUp();
    await householdWith(owner, member);
    const ref = await itemOn(owner);
    const photoId = randomUUID();
    const bytes = jpeg();

    const { item } = await json(await upload(owner, ref, photoId, bytes), 200);
    expect(item).toMatchObject({ id: ref.itemId, photoId, name: "Outlet cover" });
    expect((await itemsOf(member, ref.listId))[0]?.photoId).toBe(photoId);

    const response = await photoOf(member, photoId);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it("look missing to other households, for every route", async () => {
    const owner = await signUp();
    const outsider = await signUp();
    await householdWith(owner);
    await householdWith(outsider);
    const ref = await itemOn(owner);
    const photoId = randomUUID();
    await json(await upload(owner, ref, photoId, jpeg()), 200);

    expect(await errorCode(await photoOf(outsider, photoId), 404)).toBe("PHOTO_NOT_FOUND");
    expect(await errorCode(await upload(outsider, ref, randomUUID(), jpeg()), 404)).toBe(
      "LIST_NOT_FOUND",
    );
    expect(await errorCode(await edit(outsider, ref, { photoId: null }), 404)).toBe(
      "LIST_NOT_FOUND",
    );
    // Their own item can't take this household's photo, by link or by upload
    const theirs = await itemOn(outsider);
    expect(await errorCode(await edit(outsider, theirs, { photoId }), 404)).toBe("PHOTO_NOT_FOUND");
    expect(await errorCode(await upload(outsider, theirs, photoId, jpeg()), 409)).toBe(
      "PHOTO_ID_TAKEN",
    );
    expect((await itemsOf(owner, ref.listId))[0]?.photoId).toBe(photoId);
  });

  it("store one photo when an upload is sent twice, and replacing one unlinks the old", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const ref = await itemOn(owner);
    const first = randomUUID();
    const bytes = jpeg();

    const sent = await Promise.all([
      upload(owner, ref, first, bytes),
      upload(owner, ref, first, bytes),
    ]);
    for (const response of sent) expect((await json(response, 200)).item.photoId).toBe(first);
    expect(await db.select().from(shoppingPhoto).where(eq(shoppingPhoto.id, first))).toHaveLength(
      1,
    );
    expect((await photoRow(first))?.unlinkedAt).toBeNull();

    const second = randomUUID();
    expect((await json(await upload(owner, ref, second, jpeg()), 200)).item.photoId).toBe(second);
    expect((await photoRow(first))?.unlinkedAt).not.toBeNull();
    // The same photo can't go on a second item
    const other = await itemOn(owner, "Bin bags");
    expect(await errorCode(await upload(owner, other, second, jpeg()), 409)).toBe("PHOTO_ID_TAKEN");
  });

  it("say so when the item went before its photo arrived", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const ref = await itemOn(owner);
    await owner.api.shopping.lists[":listId"].items[":itemId"].$delete({ param: ref });

    const response = await upload(owner, ref, randomUUID(), jpeg());
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      error: { message: "That item was taken off the list, so its photo wasn't saved." },
    });
  });

  it("keep no location, and refuse what isn't a JPEG or WebP", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const ref = await itemOn(owner);
    const photoId = randomUUID();
    await json(await upload(owner, ref, photoId, jpeg(500, { withExif: true })), 200);

    const kept = await readPhoto({ householdId: household.id, photoId });
    expect(Buffer.from(kept?.bytes ?? []).includes("GPS")).toBe(false);

    const svg = new TextEncoder().encode("<svg onload=alert(1)>");
    expect(await errorCode(await upload(owner, ref, randomUUID(), svg), 400)).toBe(
      "PHOTO_NOT_AN_IMAGE",
    );
  });

  it("are sealed in the database, so a leaked or copied row gives nothing away", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const ref = await itemOn(owner);
    const photoId = randomUUID();
    const bytes = jpeg();
    await json(await upload(owner, ref, photoId, bytes), 200);

    const row = await photoRow(photoId);
    expect(row?.sealed.includes(Buffer.from(bytes.subarray(-200)))).toBe(false);
    // The same sealed bytes under another id don't open
    const copy = randomUUID();
    await db.insert(shoppingPhoto).values({ ...row, id: copy, sealed: row?.sealed ?? Buffer.of() });
    await expect(readPhoto({ householdId: household.id, photoId: copy })).rejects.toThrow();
  });

  it("refuse a photo over 512 KB, and one past the household's cap", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const ref = await itemOn(owner);

    expect(await errorCode(await upload(owner, ref, randomUUID(), jpeg(600_000)), 413)).toBe(
      "PHOTO_TOO_LARGE",
    );

    await fillPhotos(household.id, 25 * 1024 * 1024 - 1_000);
    expect(await errorCode(await upload(owner, ref, randomUUID(), jpeg(2_000)), 409)).toBe(
      "PHOTO_LIMIT_REACHED",
    );
  });

  it("let only one of two uploads at once through when the cap has room for one", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const first = await itemOn(owner, "Outlet cover");
    const second = await itemOn(owner, "Lamp");
    await fillPhotos(household.id, 25 * 1024 * 1024 - 300_000);

    const sent = await Promise.all([
      upload(owner, first, randomUUID(), jpeg(200_000)),
      upload(owner, second, randomUUID(), jpeg(200_000)),
    ]);
    expect(sent.map((response) => response.status).toSorted((a, b) => a - b)).toEqual([200, 409]);
  });

  it("are kept a while after they're taken off, so Undo can put them back, then swept", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const ref = await itemOn(owner);
    const photoId = randomUUID();
    await json(await upload(owner, ref, photoId, jpeg()), 200);

    expect((await json(await edit(owner, ref, { photoId: null }), 200)).item.photoId).toBeNull();
    await sweepPhotos(inMinutes(5));
    expect((await json(await edit(owner, ref, { photoId }), 200)).item.photoId).toBe(photoId);

    await json(await edit(owner, ref, { photoId: null }), 200);
    await sweepPhotos(inMinutes(11));
    expect(await photoRow(photoId)).toBeUndefined();
    expect(await errorCode(await edit(owner, ref, { photoId }), 404)).toBe("PHOTO_NOT_FOUND");
  });

  it("are in the answer to an edit that puts one back and renames the item", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const ref = await itemOn(owner);
    const photoId = randomUUID();
    await json(await upload(owner, ref, photoId, jpeg()), 200);
    await json(await edit(owner, ref, { photoId: null }), 200);

    const { item } = await json(await edit(owner, ref, { photoId, name: "Wall plate" }), 200);
    expect(item).toMatchObject({ photoId, name: "Wall plate" });
    expect(await itemsOf(owner, ref.listId)).toEqual([item]);
  });

  it("aren't swept once linked again, however long ago they were first taken off", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const ref = await itemOn(owner);
    const photoId = randomUUID();
    await json(await upload(owner, ref, photoId, jpeg()), 200);
    await json(await edit(owner, ref, { photoId: null }), 200);
    await json(await edit(owner, ref, { photoId }), 200);

    await sweepPhotos(inMinutes(60));

    expect(await photoRow(photoId)).toBeDefined();
    expect((await itemsOf(owner, ref.listId))[0]?.photoId).toBe(photoId);
  });

  it("come back with an item put back by Undo, and the item comes back without one swept", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const ref = await itemOn(owner);
    const items = owner.api.shopping.lists[":listId"].items;
    const photoId = randomUUID();
    await json(await upload(owner, ref, photoId, jpeg()), 200);

    expect((await items[":itemId"].$delete({ param: ref })).status).toBe(204);
    expect((await photoRow(photoId))?.unlinkedAt).not.toBeNull();
    const restored = await items.$post({
      param: { listId: ref.listId },
      json: { id: ref.itemId, name: "Outlet cover", photoId },
    });
    expect((await json(restored, 201)).item.photoId).toBe(photoId);
    expect((await photoRow(photoId))?.unlinkedAt).toBeNull();

    await items[":itemId"].$delete({ param: ref });
    await sweepPhotos(inMinutes(11));
    const late = await items.$post({
      param: { listId: ref.listId },
      json: { id: ref.itemId, name: "Outlet cover", photoId },
    });
    expect((await json(late, 201)).item.photoId).toBeNull();
  });

  it("are taken off when ticked items are cleared, and go when the household does", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const ref = await itemOn(owner);
    const photoId = randomUUID();
    await json(await upload(owner, ref, photoId, jpeg()), 200);
    await json(await edit(owner, ref, { name: "Outlet cover" }), 200);
    await owner.api.shopping.lists[":listId"].items[":itemId"].$patch({
      param: ref,
      json: { checked: true },
    });

    const cleared = owner.api.shopping.lists[":listId"]["clear-checked"].$post({
      param: { listId: ref.listId },
      json: {},
    });
    expect((await json(await cleared, 200)).removed).toBe(1);
    expect((await photoRow(photoId))?.unlinkedAt).not.toBeNull();

    const kept = randomUUID();
    await json(await upload(owner, await itemOn(owner), kept, jpeg()), 200);
    // The last member leaving deletes the household
    expect((await owner.api.households.current.leave.$post()).ok).toBe(true);
    expect(
      await db.select().from(shoppingPhoto).where(eq(shoppingPhoto.householdId, household.id)),
    ).toEqual([]);
  });

  it("go with their list, at the sweep after the Undo window", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const ref = await itemOn(owner);
    const photoId = randomUUID();
    await json(await upload(owner, ref, photoId, jpeg()), 200);

    await owner.api.shopping.lists[":listId"].$delete({ param: { listId: ref.listId } });
    await sweepPhotos(inMinutes(5));
    expect(await photoRow(photoId)).toBeDefined();
    await sweepPhotos(inMinutes(11));
    expect(await photoRow(photoId)).toBeUndefined();
  });

  describe("with an app from before photos", () => {
    it("keeps the photo when it edits the item, since it never sends photoId", async () => {
      const owner = await signUp();
      await householdWith(owner);
      const ref = await itemOn(owner);
      const photoId = randomUUID();
      await json(await upload(owner, ref, photoId, jpeg()), 200);

      const renamed = await edit(owner, ref, { name: "Outlet cover, white" });
      expect((await json(renamed, 200)).item).toMatchObject({
        name: "Outlet cover, white",
        photoId,
      });
    });

    it("puts a removed item back without its photo, which the sweep then takes", async () => {
      const owner = await signUp();
      await householdWith(owner);
      const ref = await itemOn(owner);
      const photoId = randomUUID();
      await json(await upload(owner, ref, photoId, jpeg()), 200);
      const items = owner.api.shopping.lists[":listId"].items;
      await items[":itemId"].$delete({ param: ref });

      const restored = await items.$post({
        param: { listId: ref.listId },
        json: { id: ref.itemId, name: "Outlet cover" },
      });
      expect((await json(restored, 201)).item.photoId).toBeNull();
      await sweepPhotos(inMinutes(11));
      expect(await photoRow(photoId)).toBeUndefined();
    });
  });
});

/** Photos the household already keeps, `bytes` in all, without uploading them */
async function fillPhotos(householdId: string, bytes: number) {
  const id = randomUUID();
  await db.insert(shoppingPhoto).values({
    id,
    householdId,
    contentType: "image/jpeg",
    size: bytes,
    sealed: sealBytes(jpeg(10), `shopping-photo:${householdId}:${id}`),
  });
}
