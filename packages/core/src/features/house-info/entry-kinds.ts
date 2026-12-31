import type { EntryKind } from "./house-info.api.ts";

export type KindInfo = {
  kind: EntryKind;
  name: string;
  noun: string;
  add: string;
  hint: string;
  heading: string;
  hiddenAtFirst: boolean;
  hides: string | null;
  secret: (title: string) => string;
};

const KINDS = {
  wifi: {
    name: "Wi-Fi",
    noun: "Wi-Fi",
    add: "Add Wi-Fi",
    hint: "Guests can join from its QR code.",
    heading: "Wi-Fi",
    hiddenAtFirst: true,
    hides: "the password",
    secret: (title) => `the ${title} Wi-Fi password`,
  },
  code: {
    name: "Code",
    noun: "code",
    add: "Add a code",
    hint: "Door, alarm, bike shed: anything with a code.",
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
    heading: "Notes",
    hiddenAtFirst: false,
    hides: "the note",
    secret: (title) => `the note “${title}”`,
  },
} satisfies Record<EntryKind, Omit<KindInfo, "kind">>;

export const ENTRY_KINDS: readonly KindInfo[] = Object.keys(KINDS).filter(isKnown).map(kindInfo);

function isKnown(kind: string): kind is EntryKind {
  return Object.hasOwn(KINDS, kind);
}

export function kindInfo(kind: EntryKind): KindInfo {
  return { kind, ...KINDS[kind] };
}

export function kindOf(kind: string): KindInfo | null {
  return isKnown(kind) ? kindInfo(kind) : null;
}

export const OTHER_KIND = { heading: "Other" } as const;
