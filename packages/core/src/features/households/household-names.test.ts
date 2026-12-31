import { expect, it } from "vitest";

import { suggestHouseholdNames } from "./household-names.ts";

it("suggests the surname with its small words, and leaves out middle names", () => {
  expect(suggestHouseholdNames("Robin van der Berg")[0]).toBe("Van der Berg household");
  expect(suggestHouseholdNames("Ilse Maximiliana Oosterhout")[0]).toBe("Oosterhout household");
});

it("suggests only general names without a surname, or with one too long to fit", () => {
  expect(suggestHouseholdNames(" Robin ")).toEqual(["Our place", "Home"]);
  expect(suggestHouseholdNames(`Robin ${"B".repeat(60)}`)).toEqual(["Our place", "Home"]);
});

it("takes a name written all in small letters as first name and surname", () => {
  expect(suggestHouseholdNames("robin berg")[0]).toBe("Berg household");
});
