// Everything the web app knows about each kind of House info entry, one record per kind. The API
// owns each kind's fields and lines (ADR 0004) and may add kinds: a kind it adds fails typecheck
// here until it has a full record, and older apps meet it through `kindOf` returning null.
import {
  AddressBookIcon,
  InfoIcon,
  NoteIcon,
  PasswordIcon,
  WifiHighIcon,
  type Icon,
} from "@/components/icons.ts";

import type { EntryKind } from "./house-info.api.ts";

export type KindInfo = {
  kind: EntryKind;
  /** On the kind chooser: "Wi-Fi" */
  name: string;
  /** In a sentence: "Delete code" */
  noun: string;
  add: string;
  /** What it's for, under its name when choosing one */
  hint: string;
  icon: Icon;
  /** The group heading on House info: "Codes" */
  heading: string;
  /** Whether a new entry starts shown as dots: the ones with a password or a code in them */
  hiddenAtFirst: boolean;
  /** What "Show as dots" hides; null when the kind has nothing to hide */
  hides: string | null;
  /** How a departure notice names what they knew: "the Fernhill-5G Wi-Fi password" */
  secret: (title: string) => string;
};

// In House info's order
const KINDS = {
  wifi: {
    name: "Wi-Fi",
    noun: "Wi-Fi",
    add: "Add Wi-Fi",
    hint: "Guests can join from its QR code.",
    icon: WifiHighIcon,
    heading: "Wi-Fi",
    hiddenAtFirst: true,
    hides: "the password",
    // So a network's name doesn't read as a code
    secret: (title) => `the ${title} Wi-Fi password`,
  },
  code: {
    name: "Code",
    noun: "code",
    add: "Add a code",
    hint: "Door, alarm, bike shed: anything with a code.",
    icon: PasswordIcon,
    heading: "Codes",
    hiddenAtFirst: true,
    hides: "the code",
    secret: (title) => `the ${title} code`,
  },
  contact: {
    name: "Contact",
    noun: "contact",
    add: "Add a contact",
    hint: "The landlord, the plumber, a neighbour with a key.",
    icon: AddressBookIcon,
    heading: "Contacts",
    hiddenAtFirst: false,
    hides: null,
    secret: (title) => title,
  },
  note: {
    name: "Note",
    noun: "note",
    add: "Add a note",
    hint: "How to top up the boiler, where the fuse box is.",
    icon: NoteIcon,
    heading: "Notes",
    hiddenAtFirst: false,
    hides: "the note",
    secret: (title) => `the note “${title}”`,
  },
} satisfies Record<EntryKind, Omit<KindInfo, "kind">>;

/** Every kind this build knows, in House info's order */
export const ENTRY_KINDS: readonly KindInfo[] = Object.keys(KINDS).filter(isKnown).map(kindInfo);

function isKnown(kind: string): kind is EntryKind {
  return Object.hasOwn(KINDS, kind);
}

/** The record of a kind this build knows */
export function kindInfo(kind: EntryKind): KindInfo {
  return { kind, ...KINDS[kind] };
}

/** The kind's record, or null for a kind from a newer version of the app */
export function kindOf(kind: string): KindInfo | null {
  return isKnown(kind) ? kindInfo(kind) : null;
}

/** How a kind this build doesn't know is shown: read-only, under Other */
export const OTHER_KIND: { heading: "Other"; icon: Icon } = { heading: "Other", icon: InfoIcon };
