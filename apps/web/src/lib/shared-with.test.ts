import { describe, expect, it } from "vitest";

import { youOrFirstName } from "./shared-with.ts";

describe("youOrFirstName", () => {
  const noor = { id: "u1", name: "Noor Haddad" };

  it("calls the viewer You, and you mid-sentence", () => {
    expect(youOrFirstName(noor, "u1")).toBe("You");
    expect(youOrFirstName(noor, "u1", { midSentence: true })).toBe("you");
  });

  it("calls anyone else by their first name, wherever it sits", () => {
    expect(youOrFirstName(noor, "u2")).toBe("Noor");
    expect(youOrFirstName(noor, "u2", { midSentence: true })).toBe("Noor");
  });
});
