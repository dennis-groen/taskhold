// What's typed into the entry form, one draft shape for every kind, turned into the entry's content
// on Save. The API checks the same rules (house-info.schema.ts); these catch them before the sheet
// closes, since a change the API refuses later rolls back and loses what was typed.
import { PHONE_CHARACTERS } from "@taskhold/api/entry-lines";

import { kindInfo } from "./entry-kinds.ts";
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
  if (!entry) return { ...EMPTY, sensitive: kindInfo(kind).hiddenAtFirst };
  return { ...EMPTY, ...entry.fields, sensitive: entry.sensitive };
}

/**
 * "Show as dots" for this draft: what it hides, and how it's set; null when there's nothing to
 * hide. Mirrors what `contentFrom` saves: an open network has no password to hide, and an empty
 * note has no text yet, so its switch stays put, off and disabled, and the Add button doesn't jump
 * as the first letter is typed.
 */
export function hideSwitch(
  kind: EntryKind,
  draft: EntryDraft,
): { what: string; checked: boolean; disabled: boolean } | null {
  const what = kindInfo(kind).hides;
  if (what === null || (kind === "wifi" && draft.security === "nopass")) return null;
  if (kind === "note" && !t(draft.text)) return { what, checked: false, disabled: true };
  return { what, checked: draft.sensitive, disabled: false };
}

/** The draft after picking a network's security: giving an open network a password starts it hidden again, like a new one */
export function withSecurity(draft: EntryDraft, security: WifiSecurity): EntryDraft {
  if (draft.security === "nopass") return { ...draft, security, sensitive: true };
  return { ...draft, security };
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
