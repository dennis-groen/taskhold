import {
  AddressBookIcon,
  InfoIcon,
  NoteIcon,
  PasswordIcon,
  WifiHighIcon,
  type Icon,
} from "@/components/icons.ts";

import type { EntryKind } from "./house-info.api.ts";

/** How each kind of entry is named and drawn, in the order House info lists them */
export const ENTRY_KINDS: { kind: EntryKind; name: string; add: string; icon: Icon }[] = [
  { kind: "wifi", name: "Wi-Fi", add: "Add Wi-Fi", icon: WifiHighIcon },
  { kind: "code", name: "Code", add: "Add a code", icon: PasswordIcon },
  { kind: "contact", name: "Contact", add: "Add a contact", icon: AddressBookIcon },
  { kind: "note", name: "Note", add: "Add a note", icon: NoteIcon },
];

/** The icon for each kind; kinds from a newer version of the app get OTHER_KIND_ICON */
export const KIND_ICONS: Record<EntryKind, Icon> = {
  wifi: WifiHighIcon,
  code: PasswordIcon,
  contact: AddressBookIcon,
  note: NoteIcon,
};

export const OTHER_KIND_ICON: Icon = InfoIcon;
