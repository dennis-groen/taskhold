import { describe, expect, it } from "vitest";

import { entryCardContent } from "./entry-card.ts";
import type { Entry } from "./house-info.api.ts";

const base = {
  id: "entry",
  sensitive: true,
  lines: [],
  updatedBy: null,
  updatedAt: "2026-11-01T10:00:00Z",
  createdAt: "2026-11-01T10:00:00Z",
};

function wifi(fields: { password: string; security: "WPA" | "nopass" }): Entry {
  return { ...base, kind: "wifi", title: "Fernhill", fields: { network: "Fernhill", ...fields } };
}

function contact(role: string, phone: string): Entry {
  return {
    ...base,
    sensitive: false,
    kind: "contact",
    title: "Pat",
    fields: { name: "Pat", role, phone },
  };
}

describe("what a House info card says", () => {
  it("says a network's name once, still to copy, and keeps its password hidden", () => {
    const card = entryCardContent(wifi({ password: "kettle", security: "WPA" }));
    expect(card.titleLine?.value).toBe("Fernhill");
    expect(card.answer).toEqual({ label: "Password", value: "kettle", sensitive: true });
    expect(card.without).toBeNull();
  });

  it("never shows a password kept from before a network was opened", () => {
    expect(entryCardContent(wifi({ password: "kettle", security: "nopass" }))).toMatchObject({
      answer: null,
      without: "No password",
    });
    expect(entryCardContent(wifi({ password: "", security: "WPA" })).without).toBe(
      "No password saved yet",
    );
  });

  it("puts who a contact is beside their name, and only rings a number that can ring", () => {
    expect(entryCardContent(contact("Landlord", "020 7946"))).toMatchObject({
      aside: "Landlord",
      answer: { value: "020 7946" },
      phone: "020 7946",
    });
    expect(entryCardContent(contact("", "-"))).toMatchObject({ aside: null, phone: "" });
    expect(entryCardContent(contact("Plumber", "")).answer).toBeNull();
  });
});
