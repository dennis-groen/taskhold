// What's typed into the entry form, one draft shape for every kind, turned into the entry's content
// on Save. The API checks the same rules (house-info.schema.ts); these catch them before the sheet
// closes, since a change the API refuses later rolls back and loses what was typed.
import { PHONE_CHARACTERS } from "@taskhold/api/entry-lines";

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

const t = (value: string) => value.trim();

/** Whether a phone number has something for its call button to ring */
export const canRing = (phone: string) => /\d/.test(phone);

/** What's wrong, and the field to fix it in */
export type DraftError = { error: string; field: keyof EntryDraft };

export function contentFrom(
  kind: EntryKind,
  draft: EntryDraft,
): { content: EntryContent } | DraftError {
  switch (kind) {
    case "wifi": {
      if (!t(draft.network)) return { error: "Write the network's name.", field: "network" };
      // A network without a password has nothing to keep or hide
      const open = draft.security === "nopass";
      // Or its QR code would offer to join and fail. Only here: the API still takes one without,
      // as older apps send it.
      if (!open && draft.password === "") {
        return { error: "Write the password, or pick No password.", field: "password" };
      }
      return {
        content: {
          kind,
          fields: {
            network: t(draft.network),
            password: open ? "" : draft.password,
            security: draft.security,
          },
          sensitive: open ? false : draft.sensitive,
        },
      };
    }
    case "code":
      if (!t(draft.label)) return { error: "Write what the code is for.", field: "label" };
      if (!t(draft.code)) return { error: "Write the code.", field: "code" };
      return {
        content: {
          kind,
          fields: { label: t(draft.label), code: t(draft.code) },
          sensitive: draft.sensitive,
        },
      };
    case "contact":
      if (!t(draft.name)) return { error: "Write who it is.", field: "name" };
      if (!PHONE_CHARACTERS.test(draft.phone)) {
        return {
          error: "Use only digits, spaces and + ( ) - . * # in the phone number.",
          field: "phone",
        };
      }
      // Or its call button rings nothing. Only here, like the Wi-Fi password: older apps may
      // have sent one without digits
      if (t(draft.phone) && !canRing(draft.phone)) {
        return { error: "Write a phone number with digits in it.", field: "phone" };
      }
      return {
        content: {
          kind,
          fields: { name: t(draft.name), role: t(draft.role), phone: t(draft.phone) },
          sensitive: false,
        },
      };
    case "note": {
      if (!t(draft.title)) return { error: "Give it a title.", field: "title" };
      const text = t(draft.text);
      return {
        content: {
          kind,
          fields: { title: t(draft.title), text },
          // A note with no text has nothing to hide, so text added later starts shown
          sensitive: text ? draft.sensitive : false,
        },
      };
    }
  }
}
