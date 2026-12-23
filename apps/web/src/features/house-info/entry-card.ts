// What a card on the House info page says for a kind this app knows. The API's lines repeat the
// title (a network's name) and name every value, for apps that don't know the kind; a card says
// each thing once and gives its room to what someone came for: the code, the password, the number.
import { canRing } from "./entry-draft.ts";
import type { Entry } from "./house-info.api.ts";

type Line = Entry["lines"][number];

export type EntryCardContent = {
  /** A few quiet words after the title: who a contact is */
  aside: string | null;
  /** The title as a line to copy, when it's something to type: a network's name */
  titleLine: Line | null;
  /** What the entry is for knowing, or null when it holds none (an open network) */
  answer: Line | null;
  /** The answer in a sentence, said by its buttons: "Front door code" */
  answerName: string;
  /** A number to ring, or "" */
  phone: string;
  /** Said where the answer would be when there's none */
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
        // Only a number with digits gets a call button (an older app may have saved one without)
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
