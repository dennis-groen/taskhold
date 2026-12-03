# House info entries carry plain display lines next to their typed fields

A House info entry has a kind (Wi-Fi, code, contact, note) with typed fields of its own, and the API also sends every entry with a title and plain display lines built from those fields, each marked sensitive or not. Installed apps keep running older builds, so a kind added later reaches apps that have never heard of it. With display lines they show it as a read-only entry that still copies and hides lines, and editing it says "Update taskhold to edit this". Without them, an older app would have to hide the entry or fail on it. The rule is in from the first version, while there are no older apps to support yet, because it can't be added afterwards for builds already installed.

## Considered options

- **Free-form entries only (a title and lines, no kinds):** works with every build forever, but loses the Wi-Fi QR code, a door code that is sensitive by default, and tapping a contact to call.
- **Older apps skip kinds they don't know:** simple, but a member on an old build would be missing entries their housemates can see, with no sign that anything is missing.
- **Bump the API version for each new kind:** pushes every installed app to update before it can show House info at all, for what is usually a small addition.

## Consequences

The server, not the app, decides how a kind turns into lines, so every kind needs a line builder in the API, and a test that its sensitive fields come out as sensitive lines. Display lines are only for showing: changes always send the typed fields, and an app never writes back the lines it was given. A field added to an existing kind later is the other half of the problem: an older app sends the fields it knows, so an edit keeps any stored field it didn't send (when the kind stays the same), and a new field needs a default that reads well when an older app created the entry.
