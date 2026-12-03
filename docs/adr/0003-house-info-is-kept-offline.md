# House info, sensitive lines included, is kept on the device

House info is an area like shopping and chores: the offline copy in `localStorage` holds every entry, Wi-Fi passwords and door and alarm codes included, in plain text, for up to 7 days without use. The invite code is deliberately left out of that copy, so this looks inconsistent, but House info is needed most when there is no connection ("the internet's down, what's the router password?"), and a page that says "needs a connection" fails at exactly that moment. We give it the same trust we already give a member's phone with their household's lists on it.

## Considered options

- **Online only, like the Household and Invite pages:** nothing sensitive on the device, but useless when the Wi-Fi is down or the phone is in a basement.
- **Keep only entries that aren't sensitive:** the Wi-Fi password and the door code are the entries people need offline, so this keeps everything except what matters.
- **Encrypt the copy with a key from the server or a device PIN:** a key from the server isn't there offline, and a PIN adds a step to every open, against "one tap", while anyone holding the unlocked phone can open the app anyway.

## Consequences

Marking a line sensitive only hides it on screen; it isn't stored any differently. A member who is removed, or leaves, while their phone is offline keeps a readable copy until the next successful "who's signed in" check, and in any case still remembers the codes. So the app doesn't pretend to revoke anything: the remaining members get a banner listing the sensitive entries that person knew, until each is changed or someone taps "Leave as is". Signing out, deleting the account, or someone else signing in on the device drops the copy, as for every other area.
