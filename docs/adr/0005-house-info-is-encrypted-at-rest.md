# House info is encrypted at rest with a key of its own

House info holds Wi-Fi passwords and door and alarm codes. A leaked database dump or backup would give these away, and a door code stays useful long after a leak, unlike a session that expires. Members have to read the values back (copying, the Wi-Fi QR code, the offline copy), so they can't be hashed. Each entry's fields are instead sealed with AES-256-GCM under `DATA_ENCRYPTION_KEY`, an environment variable that is never stored in the database (`apps/api/src/lib/encryption.ts`, used only by `house-info.repo.ts`). Each sealed value is bound to its household and entry id, so a row copied elsewhere won't open. The API opens entries before it answers, so the apps, the display lines (ADR 0004) and the offline copy (ADR 0003) are unchanged.

## Considered options

- **Hashing:** can't work, because the app has to show the values again.
- **Derive the key from `BETTER_AUTH_SECRET`:** no new variable to set, but rotating the auth secret would then make every household's House info unreadable.
- **Encrypt only the secret field of each kind:** leaves contacts' names and phone numbers readable, and each new kind would need its own choice of field. Sealing the whole fields object costs the same.
- **End-to-end encryption, with keys only on members' phones:** would also survive a compromised server, but members join with an invite code, so a new member's phone would need a way to receive the key, and the demo household is seeded on the server.

## Consequences

This covers a copy of the database without the API's environment: a dump, a backup, a replica, a read-only SQL injection. It doesn't cover a compromised API server, which holds the key, or a member's phone. The key has to be backed up apart from the database, and there's no rotation yet: a sealed value starts with a version and an id for its key, so rotation can be added later by opening with older keys and sealing with the new one. Nothing can query inside an entry's fields in SQL. Marking a line hidden still changes nothing about how it's stored: every entry is sealed alike.
