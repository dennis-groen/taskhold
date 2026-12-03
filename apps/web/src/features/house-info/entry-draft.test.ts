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
      field: "code",
    });
    expect(contentFrom("contact", draftFrom("contact"))).toEqual({
      error: "Write who it is.",
      field: "name",
    });
  });

  it("catches a phone number the API would refuse, before the sheet closes", () => {
    const draft = { ...draftFrom("contact"), name: "Pat", phone: "0612 ext 3" };
    expect(contentFrom("contact", draft)).toMatchObject({ field: "phone" });
    expect(contentFrom("contact", { ...draft, phone: "( )" })).toMatchObject({ field: "phone" });
    expect(contentFrom("contact", { ...draft, phone: "" })).toHaveProperty("content");
    expect(contentFrom("contact", { ...draft, phone: "+44 (0)20 7946-0958 #2" })).toHaveProperty(
      "content",
    );
  });

  it("asks for a password unless the network has none, so its QR code can join", () => {
    expect(contentFrom("wifi", { ...draftFrom("wifi"), network: "Fernhill" })).toEqual({
      error: "Write the password, or pick No password.",
      field: "password",
    });
  });

  it("doesn't keep a note with no text hidden, so text added later starts shown", () => {
    const draft = { ...draftFrom("note"), title: "Bins", sensitive: true };
    expect(contentFrom("note", draft)).toMatchObject({ content: { sensitive: false } });
    expect(contentFrom("note", { ...draft, text: "Tuesday" })).toMatchObject({
      content: { sensitive: true },
    });
  });

  it("drops the password of a network set to no password, so nothing is left to hide", () => {
    const draft = {
      ...draftFrom("wifi"),
      network: "Guest",
      password: "old",
      security: "nopass",
    } as const;
    expect(contentFrom("wifi", draft)).toEqual({
      content: {
        kind: "wifi",
        fields: { network: "Guest", password: "", security: "nopass" },
        sensitive: false,
      },
    });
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
