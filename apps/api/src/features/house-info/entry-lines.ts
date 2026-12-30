import type { EntryContent, EntryLine } from "./house-info.schema.ts";

export const PHONE_CHARACTERS = /^[0-9+()\-.\s*#]*$/;

export function entryLines(content: EntryContent): { title: string; lines: EntryLine[] } {
  const { sensitive } = content;
  switch (content.kind) {
    case "wifi": {
      const { network, password, security } = content.fields;
      const hasPassword = security !== "nopass" && password !== "";
      return {
        title: network,
        lines: [
          { label: "Network", value: network, sensitive: false },
          ...(hasPassword ? [{ label: "Password", value: password, sensitive }] : []),
        ],
      };
    }
    case "code":
      return {
        title: content.fields.label,
        lines: [{ label: "Code", value: content.fields.code, sensitive }],
      };
    case "contact": {
      const { name, role, phone } = content.fields;
      return {
        title: name,
        lines: [
          ...(role ? [{ label: "Who they are", value: role, sensitive: false }] : []),
          ...(phone ? [{ label: "Phone", value: phone, sensitive: false }] : []),
        ],
      };
    }
    case "note": {
      const { title, text } = content.fields;
      return { title, lines: text ? [{ label: "Note", value: text, sensitive }] : [] };
    }
  }
}
