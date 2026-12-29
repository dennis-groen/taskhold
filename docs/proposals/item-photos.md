# Proposal: a photo on a shopping item

Status: built on this branch. Area: Shopping (`apps/api/src/features/shopping/`, `apps/web/src/features/shopping/`). One new table, one new column on `shopping_item`, two new routes, an optional `photoId` on items and on two requests, two new offline changes.

## The problem

Someone needed a cover for a power outlet. At the shop there were six kinds, and they couldn't remember which one. They went home, took a picture, and went back. A photo on the item would have saved the trip.

taskhold's goal is to spend as little time in it as possible. Some things on a list can't be said in a name: the right outlet cover, the shampoo with the green cap, the size of a bin bag, a lamp's fitting. Today people put a photo in WhatsApp and scroll for it in the aisle.

## Goals

- Adding a photo to an item is a couple of taps from the item, and the camera opens straight away on a phone.
- In the shop, the photo opens with one tap from the list, with poor signal or none.
- A photo taken without signal isn't lost: it waits and uploads later, like a tick.
- The list stays the list: rows stay one line, and a photo is a small mark, not a thumbnail.
- Photos are private to the household, encrypted at rest, and carry no location.
- Installed apps on an older build keep working, and show the item without its photo.

Non-goals: more than one photo per item, photos on chores, meals or to-dos, captions, drawing on photos, and sharing a photo outside the household. Changing how lists sort into aisles for non-grocery lists is a separate follow-up.

## The design

### On the list

An item with a photo carries a small camera mark after its name, in the muted text colour, like the housemate's avatar beside it. The row stays one line (see [shopping-list-density.md](shopping-list-density.md)): the mark is 20px of glyph inside a 44px target, and the name truncates before the mark does.

Tapping the mark opens the photo full screen, over a dark backdrop, with the item's name and amount underneath, so you can hold the phone next to the shelf. ✕, Escape, or swiping down closes it. Tapping the name still opens the edit sheet, as today.

Screen readers hear "Photo of Outlet cover" for the mark, and the row's checkbox says "Has a photo" in its description.

### In the edit sheet

The item's edit sheet gets a Photo section above Save:

- Without a photo: **Add photo**. On a phone it opens the camera (`<input type="file" accept="image/*" capture="environment">`); the system sheet also offers the photo library. On a computer it opens the file picker.
- With a photo: a thumbnail that opens it full screen, **Replace** and **Remove**.

Adding or replacing saves at once. The sheet's other fields still wait for Save, but a photo is effort to take, so it isn't lost by swiping the sheet away. Removing or retaking offers Undo in the line under the photo ("Photo removed. Undo", "New photo saved. Undo") rather than a toast, which would sit over the sheet's Save.

### Shrinking before upload

The phone shrinks the photo before it goes anywhere (`lib/shrink-image.ts`): `createImageBitmap` with the photo's orientation, drawn on a canvas with its longest side at most 1280px, then encoded as WebP, or JPEG where the browser can't (Safari). Quality steps down from 0.8 until it's under about 150 KB, and never goes over the API's 512 KB cap (`@taskhold/api/photo-limits`, which both apps read).

Re-encoding through a canvas keeps only the pixels, so EXIF goes, location included. The API strips JPEG and WebP metadata segments again on the way in (`photo-bytes.ts`), so a photo sent some other way carries no location either.

### Offline

The moment you need a photo is in a shop with poor signal, so both directions work without one.

- **Keeping photos.** Whenever a list the device has arrives or changes (the lists loaded ahead included, and lists restored from the offline copy, which are loaded again once per run), and when the connection comes back, the app fetches the photos of its items that the device doesn't have and keeps them in IndexedDB (`lib/photo-store.ts`), as blobs keyed by photo id. A photo id never changes what it points to (replacing makes a new id), so a kept photo never goes stale. Photos no list on the device refers to any more are dropped. The store is tied to the person like the offline copy: signing out, or someone else signing in, empties it.
- **Taking a photo offline.** The shrunk photo goes into the same store under a new id the app picks, and the item shows it straight away. The change (`shopping/photo`, through `defineChange`) carries only ids; its `send` reads the blob back from the store and uploads it. Changes are JSON in `localStorage`, so the blob can't travel in the change itself. A change waiting across a restart finds its blob still there. If the blob has gone (storage cleared), the upload fails and rolls back with "Couldn't save the photo".
- **Showing a photo** reads the store first, then the API. With neither, the full-screen view says "This photo isn't on this phone yet. It loads when you're back online."

### Storage (API)

- **Table** `shopping_photo`: id (the app's), household, who added it, content type, size, the sealed bytes (`bytea`), when it was made, and `unlinked_at`. Kept in Postgres for now ([ADR 0008](../adr/0008-item-photos-are-kept-in-postgres.md)). Only `shopping-photos.repo.ts` reads or writes the bytes, so object storage later changes that file and the sweep, nothing else.
- **Encrypted at rest** under `DATA_ENCRYPTION_KEY`, like House info ([ADR 0005](../adr/0005-house-info-is-encrypted-at-rest.md)), with AES-256-GCM bound to the household and photo id (`sealBytes` in `lib/encryption.ts`). A photo of a shelf isn't a door code, but photos taken at home can show more than intended, and sealing costs little.
- **Item link:** `shopping_item.photo_id`, nullable, unique, so a photo belongs to one item and an item has one photo.
- **Routes:**
  - `PUT /api/shopping/lists/:listId/items/:itemId/photo/:photoId`, body the image bytes. Stores the photo and links it to the item in one transaction, so a dropped connection never leaves half of it. Sending it again links the same photo and answers the same (it's idempotent, so it can wait offline and be retried). A photo id another household uses answers 409. Replacing unlinks the old photo.
  - `GET /api/shopping/photos/:photoId`: the bytes, with `Cache-Control: no-store` (first built with a year's caching, which outlasted signing out). Another household's photo, or one that's gone, is 404.
  - `PATCH …/items/:itemId` takes an optional `photoId` (null removes the photo; an id links a photo that's still kept, for Undo). `POST …/items` takes an optional `photoId`, for Undo of a removed item.
- **Checks on the way in:** JPEG or WebP by their first bytes (the header isn't trusted), at most 512 KB, metadata stripped. The app's global body limit (64 KB) skips this one route, which has its own limit and answers 413 `PHOTO_TOO_LARGE`.
- **Caps:** 512 KB a photo; 25 MB a household (about 170 photos), counted over every photo it keeps, including ones waiting to be swept. Past it: 409 `PHOTO_LIMIT_REACHED`, "Your household has as many photos as it can keep. Remove some from items first." The check and the insert take turns per household (an advisory lock), so two uploads at once can't both slip under it.
- **CSP:** `img-src` gains `blob:`, since kept photos show through object URLs. Nothing else changes: the photo route is on the app's own origin.

### When a photo goes

Removing a photo, replacing it, deleting its item, Clear checked off and Done shopping all **unlink** it: the item no longer points to it and `unlinked_at` is set. A sweep (`shopping.scheduler.ts`, every five minutes) deletes photos unlinked for more than 10 minutes. Deleting a list unlinks its items' photos first. A photo linked again always has `unlinked_at` cleared in the same write, so the sweep never deletes one an Undo has just put back.

That's how Undo keeps photos, the way it keeps ids and ticks. Undo of a removed or cleared item adds it back with the same id and now its `photoId`; Undo of Remove photo links it again. Either finds the photo still there inside the window. This is the same choice as for shopping items themselves (create again, rather than hold back the delete as chores do in [ADR 0001](../adr/0001-chore-deletes-wait-for-the-undo-window.md)): a photo has no history to lose, and the sweep keeps it long enough for any Undo toast. An Undo sent much later from a phone that was offline finds the photo gone; the item comes back without it rather than failing.

Deleting a list or a household deletes its photos (the household by cascade, a list's through the sweep). Someone leaving keeps their photos on the household's items, like the items they added.

### Live updates

Adding, replacing and removing a photo are item writes under `householdWrites("shopping")` and call `scope.changed()`, so housemates' lists refetch and their phones fetch the new photo when they open the list. Nothing new in the live feed.

### Demo

Demo visitors can add photos: it's the feature's whole point, and a demo can't show it otherwise. A demo household's cap is 3 MB (about 20 photos), and its photos go with it after a day. Each upload counts against the demo's write budget like any change.

Screenshots: [list](item-photos/item-photo-list.light.png) · [sheet](item-photos/item-photo-sheet-with-photo.light.png) · [full screen](item-photos/item-photo-full-screen.dark.png) · [removed, with Undo](item-photos/item-photo-removed.dark.png) · [a list without photos](item-photos/list-without-photos.light.png) (`pnpm screenshots --scene item-photo`).

### Older apps

- **What does the older app show?** Items gain `photoId: string | null`. An app from before photos ignores it and shows the item without a camera mark. True, if less useful.
- **What does it send back?** Its edits never send `photoId`, so a rename from an older app leaves the photo alone (tested). Its Undo of a removed or cleared item re-adds the item without `photoId`: the item comes back without its photo, which is then swept. Acceptable for a window of days while apps switch; tested so it doesn't fail.
- **Offline changes:** `restore` and `edit` gain an optional field (`photoId` in a restored item and in an edit's changes). Changes waiting from an older app have none and mean what they meant. No `VERSION` bump. The two new changes are new keys.
- `pnpm contract:update` adds the routes and the optional fields. The contract test flags one break, accepted in `contract/accepted-breaks.json`: `restore`'s items gain an optional `photoId`. An Undo waiting from an older app has none and brings the item back without a photo, as it would have (tested by "puts a removed item back with its photo, and one saved before photos without").

### Possible follow-ups

- Trip notifications (PR #107: "New on Groceries · Oat milk · from Hannah") could say when an item has a photo ("Outlet cover 📷"), so the shopper knows to look. Not built here.
- Adding a photo from the dock while adding the item.
- Object storage, if photos ever outgrow Postgres (ADR 0008 says when).

## Privacy

- Photos are seen only by members of the household, through an authenticated route; another household gets 404, and the bytes are sealed in the database.
- No location: re-encoded on the phone, metadata stripped again by the API.
- Wide events log only ids and sizes (`photo_id`, `photo_bytes`), never image content or names.
- The phone keeps kept photos in IndexedDB until they're no longer on any list it has, or the person signs out. A shared family tablet keeps them like it keeps the lists.

## How it's tested

- **`photo-bytes.test.ts`** (API, unit): JPEG and WebP sniffing, refusing anything else, stripping EXIF and XMP and keeping the image.
- **`shopping-photos.test.ts`** (API, integration):
  - upload links the photo, and the item says so; the photo comes back byte for byte with the long cache header;
  - every route answers 404 for another household; a photo id another household uses is 409;
  - a retried upload links once; replacing unlinks the old one;
  - over 512 KB is 413, past the household cap 409, and two uploads at once can't both pass it (`Promise.all`);
  - stored bytes are sealed, so a copied row opens nothing;
  - remove, delete, clear checked off unlink; the sweep deletes only what's been unlinked for 10 minutes;
  - Undo: restoring an item with its `photoId` keeps the photo; restoring after the sweep brings the item back without it;
  - older apps: an edit without `photoId` keeps the photo; a restore without it brings the item back.
- **`photo-commands` in `shopping-commands.test.ts`** (web, real `QueryClient`): adding shows at once and keeps the blob; removing offers Undo that puts it back; replacing.
- **`shopping.changes.test.ts`:** the photo change uploads from the store and rolls back without a blob; a restore without `photoId` replays as before.
- **`item-photos.test.ts`:** which photos a list needs kept and which go.
- **`shrink-image.test.ts`:** the size it draws at, and the quality steps.
- **Scene** `pnpm screenshots --scene item-photo`: the list with a camera mark, the edit sheet with a photo, and the full-screen view, light and dark, with `--tap-targets`.

Untested here: the camera on a real iPhone and Android phone (the `capture` attribute, HEIC from the iPhone camera decoding in `createImageBitmap`), and IndexedDB eviction on iOS after weeks without use.

## Review

Two reviewers, a UI designer and a UX designer who is also a daily user, scored the screens from `pnpm screenshots --scene item-photo` over four rounds: UI 7.5, 8.6, 8.8, 9.1; UX 7, 8.5, 9. Main changes from review: photos of every list on the device are kept, not only opened ones, and restored lists load again once per run; Try again on weak signal; Undo for Remove photo and Retake inline in the sheet instead of a toast over Save; one live region for screen readers, with focus kept after the controls change.

Left for later: zoom in the full-screen view (double-tap or pinch; the small print is often the point), tapping the backdrop to close it (swiping down does), and a different glyph for "has a photo" than the camera (the offline precache is at its cap).
