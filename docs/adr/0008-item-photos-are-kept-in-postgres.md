# Item photos are kept in Postgres

A photo on a shopping item ([proposal](../proposals/item-photos.md)) is stored in the database, in `shopping_photo`, as sealed bytes, rather than in object storage (S3 or the like). A household keeps a handful of photos (outlet covers, bulb fittings), each shrunk on the phone to about 150 KB, at most 512 KB, and at most 25 MB a household (3 MB a demo). At that size Postgres holds them without trouble, and keeping them there means no second service to run, pay for, back up, secure and keep in step: a photo goes with its household in the same transaction and the same cascade, it's in the same backup as the item that points at it, and the tests run against the real thing. The bytes are sealed under `DATA_ENCRYPTION_KEY` and bound to the household and photo id, as House info's fields are ([ADR 0005](0005-house-info-is-encrypted-at-rest.md)), so a dump or backup shows no photos.

Everything that reads or writes the bytes is in `shopping-photos.repo.ts`. The routes, the service, the item's `photoId` and the apps only know a photo by its id, and the API serves it from its own route (`GET /api/shopping/photos/:photoId`, kept by the app on the phone, since an id never changes what it points to). Moving to object storage changes that repo and the sweep, and nothing the apps see.

## Considered options

- **Object storage from the start:** scales without limit and keeps the database small, but it's another service with its own credentials, backups, lifecycle rules and encryption, for photos that would fit in a few gigabytes for thousands of households. Serving through signed URLs would also put another origin in the CSP and in the app's offline story.
- **Photos on the phones only, never uploaded:** private and free, but the point is that a housemate's photo reaches the shopper.
- **Postgres large objects (`lo`):** streams large values, which these aren't, and they don't go with their row by themselves.

## Consequences

- Every byte is in every backup and replica. A household at its cap adds 25 MB; 1,000 households with ten photos each add about 1.5 GB.
- Each photo is read through the API process and Node's memory, a request at a time. The phone keeps photos once fetched, so a photo is read rarely.
- `pg_dump` and restores grow with photos. A dump that leaves out `shopping_photo` data still restores the rest.
- **When to move:** when photos pass about 10 GB, or a fifth of the database, or when photo reads show in the API's latency. Then put the bytes in object storage behind the same repo functions, sealed the same way, and copy the rows across.
