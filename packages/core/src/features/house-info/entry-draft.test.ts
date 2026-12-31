import { describe, expect, it } from "vitest";

import { contentFrom, draftFrom, hideSwitch, withSecurity } from "./entry-draft.ts";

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

  it("catches a phone number the API would refuse, before the sheet closes", () => {
    const draft = { ...draftFrom("contact"), name: "Pat", phone: "0612 ext 3" };
    expect(contentFrom("contact", draft)).toMatchObject({ field: "phone" });
    expect(contentFrom("contact", { ...draft, phone: "( )" })).toMatchObject({ field: "phone" });
    expect(contentFrom("contact", { ...draft, phone: "" })).toHaveProperty("content");
    expect(contentFrom("contact", { ...draft, phone: "+44 (0)20 7946-0958 #2" })).toHaveProperty(
      "content",
    );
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

describe("the Show as dots switch", () => {
  it("isn't there for a contact, which has nothing to hide", () => {
    expect(hideSwitch("contact", draftFrom("contact"))).toBeNull();
  });

  it("isn't there for an open network", () => {
    expect(hideSwitch("wifi", { ...draftFrom("wifi"), security: "nopass" })).toBeNull();
  });

  it("hides a network's password, checked when it's set to show as dots", () => {
    const draft = draftFrom("wifi");
    expect(hideSwitch("wifi", draft)).toEqual({
      what: "the password",
      checked: true,
      disabled: false,
    });
    expect(hideSwitch("wifi", { ...draft, sensitive: false })).toMatchObject({ checked: false });
  });

  it("is off and disabled on a note with no text, even when it's set to hide", () => {
    const draft = { ...draftFrom("note"), sensitive: true };
    expect(hideSwitch("note", draft)).toEqual({
      what: "the note",
      checked: false,
      disabled: true,
    });
    expect(hideSwitch("note", { ...draft, text: "   " })).toMatchObject({ disabled: true });
    expect(hideSwitch("note", { ...draft, text: "Tuesday" })).toEqual({
      what: "the note",
      checked: true,
      disabled: false,
    });
  });

  it("starts the password hidden when an open network is given one", () => {
    const open = { ...draftFrom("wifi"), security: "nopass", sensitive: false } as const;
    expect(withSecurity(open, "WPA")).toEqual({ ...open, security: "WPA", sensitive: true });
  });

  it("leaves hiding as it was when a network with a password changes security", () => {
    const shown = { ...draftFrom("wifi"), sensitive: false };
    expect(withSecurity(shown, "WEP")).toEqual({ ...shown, security: "WEP" });
  });
});
