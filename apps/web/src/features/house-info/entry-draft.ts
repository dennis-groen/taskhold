// What's typed into the entry form, kept for every kind at once so switching kinds while adding
// keeps what was typed, and turned into the entry's content on Save. The API checks the same rules
// (house-info.schema.ts); these catch what's missing before the sheet closes.
import type { EntryContent, EntryKind } from "./house-info.api.ts";

export type WifiSecurity = "WPA" | "WEP" | "nopass";

export type EntryDraft = {
  network: string;
  password: string;
  security: WifiSecurity;
  label: string;
  code: string;
  name: string;
  role: string;
  phone: string;
  title: string;
  text: string;
  sensitive: boolean;
};

/** Whether a new entry of the kind starts hidden: the ones with a password or a code in them */
const HIDDEN_AT_FIRST: Record<EntryKind, boolean> = {
  wifi: true,
  code: true,
  contact: false,
  note: false,
};

const EMPTY = {
  network: "",
  password: "",
  security: "WPA",
  label: "",
  code: "",
  name: "",
  role: "",
  phone: "",
  title: "",
  text: "",
} as const satisfies Omit<EntryDraft, "sensitive">;

/** The form for a new entry of `kind`, or for changing `entry` */
export function draftFrom(kind: EntryKind, entry?: EntryContent): EntryDraft {
  if (!entry) return { ...EMPTY, sensitive: HIDDEN_AT_FIRST[kind] };
  return { ...EMPTY, ...entry.fields, sensitive: entry.sensitive };
}

/** A new kind picked while adding: hidden or not as that kind starts, the rest as typed */
export function switchKind(draft: EntryDraft, kind: EntryKind): EntryDraft {
  return { ...draft, sensitive: HIDDEN_AT_FIRST[kind] };
}

const t = (value: string) => value.trim();

export function contentFrom(
  kind: EntryKind,
  draft: EntryDraft,
): { content: EntryContent } | { error: string } {
  switch (kind) {
    case "wifi":
      if (!t(draft.network)) return { error: "Write the network's name." };
      return {
        content: {
          kind,
          fields: { network: t(draft.network), password: draft.password, security: draft.security },
          sensitive: draft.sensitive,
        },
      };
    case "code":
      if (!t(draft.label)) return { error: "Write what the code is for." };
      if (!t(draft.code)) return { error: "Write the code." };
      return {
        content: {
          kind,
          fields: { label: t(draft.label), code: t(draft.code) },
          sensitive: draft.sensitive,
        },
      };
    case "contact":
      if (!t(draft.name)) return { error: "Write who it is." };
      return {
        content: {
          kind,
          fields: { name: t(draft.name), role: t(draft.role), phone: t(draft.phone) },
          sensitive: false,
        },
      };
  }
  if (!t(draft.title)) return { error: "Give it a title." };
  return {
    content: {
      kind,
      fields: { title: t(draft.title), text: t(draft.text) },
      sensitive: draft.sensitive,
    },
  };
}
