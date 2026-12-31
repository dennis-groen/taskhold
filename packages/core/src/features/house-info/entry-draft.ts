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

export function draftFrom(kind: EntryKind, entry?: EntryContent): EntryDraft {
  if (!entry) return { ...EMPTY, sensitive: kindInfo(kind).hiddenAtFirst };
  return { ...EMPTY, ...entry.fields, sensitive: entry.sensitive };
}

export function hideSwitch(
  kind: EntryKind,
  draft: EntryDraft,
): { what: string; checked: boolean; disabled: boolean } | null {
  const what = kindInfo(kind).hides;
  if (what === null || (kind === "wifi" && draft.security === "nopass")) return null;
  if (kind === "note" && !t(draft.text)) return { what, checked: false, disabled: true };
  return { what, checked: draft.sensitive, disabled: false };
}

export function withSecurity(draft: EntryDraft, security: WifiSecurity): EntryDraft {
  if (draft.security === "nopass") return { ...draft, security, sensitive: true };
  return { ...draft, security };
}

const t = (value: string) => value.trim();

export const canRing = (phone: string) => /\d/.test(phone);

export type DraftError = { error: string; field: keyof EntryDraft };

export function contentFrom(
  kind: EntryKind,
  draft: EntryDraft,
): { content: EntryContent } | DraftError {
  switch (kind) {
    case "wifi": {
      if (!t(draft.network)) return { error: "Write the network's name.", field: "network" };
      const open = draft.security === "nopass";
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
          sensitive: text ? draft.sensitive : false,
        },
      };
    }
  }
}
