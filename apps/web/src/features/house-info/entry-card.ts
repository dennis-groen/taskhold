import { canRing } from "./entry-draft.ts";
import type { Entry } from "./house-info.api.ts";

type Line = Entry["lines"][number];

export type EntryCardContent = {
  aside: string | null;
  titleLine: Line | null;
  answer: Line | null;
  answerName: string;
  phone: string;
  without: string | null;
};

export function entryCardContent(entry: Entry): EntryCardContent {
  const { title, sensitive } = entry;
  const nothing = { aside: null, titleLine: null, phone: "", without: null };
  switch (entry.kind) {
    case "wifi": {
      const { network, password, security } = entry.fields;
      const open = security === "nopass";
      const without = open ? "No password" : "No password saved yet";
      const answer = open || !password ? null : { label: "Password", value: password, sensitive };
      return {
        ...nothing,
        titleLine: { label: "Network", value: network, sensitive: false },
        answer,
        answerName: `${title} password`,
        without: answer ? null : without,
      };
    }
    case "code":
      return {
        ...nothing,
        answer: { label: "Code", value: entry.fields.code, sensitive },
        answerName: `${title} code`,
      };
    case "contact": {
      const { role, phone } = entry.fields;
      return {
        ...nothing,
        aside: role || null,
        answer: phone ? { label: "Phone", value: phone, sensitive: false } : null,
        answerName: `${title}'s number`,
        phone: canRing(phone) ? phone : "",
      };
    }
    case "note": {
      const { text } = entry.fields;
      return {
        ...nothing,
        answer: text ? { label: "Note", value: text, sensitive } : null,
        answerName: `${title} note`,
      };
    }
  }
}
