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
export const ENTRY_KINDS: {
  kind: EntryKind;
  name: string;
  /** In a sentence: "Delete code" */
  noun: string;
  add: string;
  /** What it's for, under its name when choosing one */
  hint: string;
  icon: Icon;
}[] = [
  {
    kind: "wifi",
    name: "Wi-Fi",
    noun: "Wi-Fi",
    add: "Add Wi-Fi",
    hint: "Guests can join from its QR code.",
    icon: WifiHighIcon,
  },
  {
    kind: "code",
    name: "Code",
    noun: "code",
    add: "Add a code",
    hint: "Door, alarm, bike shed: anything with a code.",
    icon: PasswordIcon,
  },
  {
    kind: "contact",
    name: "Contact",
    noun: "contact",
    add: "Add a contact",
    hint: "The landlord, the plumber, a neighbour with a key.",
    icon: AddressBookIcon,
  },
  {
    kind: "note",
    name: "Note",
    noun: "note",
    add: "Add a note",
    hint: "How to top up the boiler, where the fuse box is.",
    icon: NoteIcon,
  },
];

/** The icon for each kind; kinds from a newer version of the app get OTHER_KIND_ICON */
export const KIND_ICONS: Record<EntryKind, Icon> = {
  wifi: WifiHighIcon,
  code: PasswordIcon,
  contact: AddressBookIcon,
  note: NoteIcon,
};

export const OTHER_KIND_ICON: Icon = InfoIcon;
