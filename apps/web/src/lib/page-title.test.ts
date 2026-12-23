import { describe, expect, it } from "vitest";

import { pageTitle } from "./page-title.ts";

const LISTS = [{ id: "a1", name: "Groceries" }];

describe("pageTitle", () => {
  it("names the page before the app", () => {
    expect(pageTitle("/chores", LISTS)).toBe("Chores · taskhold");
    expect(pageTitle("/household/", LISTS)).toBe("Household · taskhold");
  });

  it("names an open list, and says Shopping until its name is known", () => {
    expect(pageTitle("/lists/a1", LISTS)).toBe("Groceries · Shopping · taskhold");
    expect(pageTitle("/lists/a1", [])).toBe("Shopping · taskhold");
  });

  it("has a name for every page in a household, so a new one can't be missed", () => {
    const pages = Object.keys(import.meta.glob("../routes/_household/**/*.tsx"))
      .map((file) => file.replace("../routes/_household", "").replace(/(\/index)?\.tsx$/, ""))
      // An open list is named after itself, and /dashboard only redirects
      .filter((page) => !page.includes("$") && page !== "/dashboard");
    expect(pages.length).toBeGreaterThan(10);
    expect(pages.filter((page) => pageTitle(page, []) === "taskhold")).toEqual([]);
  });
});
