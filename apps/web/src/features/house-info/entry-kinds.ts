import {
  AddressBookIcon,
  InfoIcon,
  NoteIcon,
  PasswordIcon,
  WifiHighIcon,
  type Icon,
} from "@/components/icons.ts";

import type { EntryKind } from "./house-info.api.ts";
import { m } from "@/paraglide/messages.js";

/** How each kind of entry is named and drawn, in the order House info lists them */
export const ENTRY_KINDS: {
  kind: EntryKind;
  name: string;
  /** The sheet's eyebrow when changing one */
  change: string;
  /** Its delete button */
  remove: string;
  add: string;
  /** What it's for, under its name when choosing one */
  hint: string;
  icon: Icon;
}[] = [
  {
    kind: "wifi",
    name: m.house_info_kind_wifi(),
    change: m.house_info_change_wifi(),
    remove: m.house_info_delete_wifi(),
    add: m.house_info_add_wifi(),
    hint: m.house_info_hint_wifi(),
    icon: WifiHighIcon,
  },
  {
    kind: "code",
    name: m.house_info_kind_code(),
    change: m.house_info_change_code(),
    remove: m.house_info_delete_code(),
    add: m.house_info_add_code(),
    hint: m.house_info_hint_code(),
    icon: PasswordIcon,
  },
  {
    kind: "contact",
    name: m.house_info_kind_contact(),
    change: m.house_info_change_contact(),
    remove: m.house_info_delete_contact(),
    add: m.house_info_add_contact(),
    hint: m.house_info_hint_contact(),
    icon: AddressBookIcon,
  },
  {
    kind: "note",
    name: m.house_info_kind_note(),
    change: m.house_info_change_note(),
    remove: m.house_info_delete_note(),
    add: m.house_info_add_note(),
    hint: m.house_info_hint_note(),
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
