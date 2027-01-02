import { expect, it } from "vitest";

import { pageShape } from "./page-shape.ts";

it("knows the title of a tab's first page before the page has loaded", () => {
  expect(pageShape("/today")).toEqual({ slab: "overview", title: "Today" });
  expect(pageShape("/chores")).toEqual({ slab: "overview", title: "Chores" });
  expect(pageShape("/lists/")).toEqual({ slab: "overview", title: "Shopping" });
});

it("gives pages inside an area the compact bar, with counts on a list", () => {
  expect(pageShape("/lists/0b9f")).toEqual({ slab: "compact", counts: true });
  for (const path of ["/household/away", "/invite"])
    expect(pageShape(path)).toEqual({ slab: "compact", counts: false });
});

it("draws no slab where the page has none", () => {
  for (const path of ["/", "/onboarding", "/nowhere"]) expect(pageShape(path).slab).toBe("none");
});
