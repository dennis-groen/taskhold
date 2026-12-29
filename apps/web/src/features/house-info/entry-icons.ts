import {
  AddressBookIcon,
  InfoIcon,
  NoteIcon,
  PasswordIcon,
  WifiHighIcon,
  type Icon,
} from "@/components/icons.ts";

import type { EntryKind } from "./house-info.api.ts";

/** The icon of each kind of House info entry. Apart from entry-kinds.ts, so its rules load no icons */
export const ENTRY_ICONS: Record<EntryKind, Icon> = {
  wifi: WifiHighIcon,
  code: PasswordIcon,
  contact: AddressBookIcon,
  note: NoteIcon,
};

/** The icon of a kind this build doesn't know */
export const OTHER_ICON: Icon = InfoIcon;
