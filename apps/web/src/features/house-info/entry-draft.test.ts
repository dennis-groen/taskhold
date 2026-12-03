import { describe, expect, it } from "vitest";

import { contentFrom, draftFrom } from "./entry-draft.ts";

describe("what the entry form sends", () => {
  it("starts a new code and Wi-Fi hidden, a note shown", () => {
    expect(draftFrom("code").sensitive).toBe(true);
    expect(draftFrom("wifi").sensitive).toBe(true);
    expect(draftFrom("note").sensitive).toBe(false);
  });

  it("sends only the kind's own fields, trimmed, but keeps a password's spaces", () => {
    const draft = {
      ...draftFrom("wifi"),
      network: "  Fernhill ",
      password: " pass word ",
      label: "x",
    };
    expect(contentFrom("wifi", draft)).toEqual({
      content: {
        kind: "wifi",
        fields: { network: "Fernhill", password: " pass word ", security: "WPA" },
        sensitive: true,
      },
    });
  });

  it("says what's missing", () => {
    expect(contentFrom("code", { ...draftFrom("code"), label: "Front door" })).toEqual({
      error: "Write the code.",
    });
    expect(contentFrom("contact", draftFrom("contact"))).toEqual({ error: "Write who it is." });
  });

  it("fills the form from an entry, so saving it unchanged sends the same", () => {
    const content = {
      kind: "contact",
      fields: { name: "Pat", role: "Landlord", phone: "+44 1" },
      sensitive: false,
    } as const;
    expect(contentFrom("contact", draftFrom("contact", content))).toEqual({ content });
  });
});
