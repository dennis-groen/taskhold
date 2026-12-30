import {
  AddressBookIcon,
  InfoIcon,
  NoteIcon,
  PasswordIcon,
  WifiHighIcon,
  type Icon,
} from "@/components/icons.ts";

import type { EntryKind } from "./house-info.api.ts";

export const ENTRY_ICONS: Record<EntryKind, Icon> = {
  wifi: WifiHighIcon,
  code: PasswordIcon,
  contact: AddressBookIcon,
  note: NoteIcon,
};

export const OTHER_ICON: Icon = InfoIcon;
