import { describe, expect, it } from "vitest";

import { PencilSimpleIcon, TrashIcon } from "./icons.ts";
import {
  formatMenuLabel,
  groupMenuItems,
  MORE_MENU_GROUPS,
  type MoreMenuGroup,
  type MoreMenuItem,
} from "./more-menu-groups.ts";

function item(group: MoreMenuGroup, label: string): MoreMenuItem {
  return {
    group,
    label,
    icon: group === "danger" ? TrashIcon : PencilSimpleIcon,
    onSelect: () => {},
  };
}

describe("groupMenuItems", () => {
  it("orders sections by canonical semantic group regardless of input order", () => {
    const sections = groupMenuItems([
      item("danger", "Delete"),
      item("copy", "Copy link"),
      item("edit", "Rename"),
      item("open", "View details"),
      item("move", "Move to chores"),
      item("create", "Duplicate"),
    ]);

    expect(sections.map((section) => section.group)).toEqual([...MORE_MENU_GROUPS]);
    expect(sections.map((section) => section.items.map((i) => i.label))).toEqual([
      ["View details"],
      ["Rename"],
      ["Duplicate"],
      ["Move to chores"],
      ["Copy link"],
      ["Delete"],
    ]);
  });

  it("preserves relative order within a group and omits empty groups", () => {
    const sections = groupMenuItems([
      item("danger", "Delete list"),
      item("edit", "Rename"),
      item("edit", "Change category"),
    ]);

    expect(sections.map((section) => section.group)).toEqual(["edit", "danger"]);
    expect(sections[0]?.items.map((i) => i.label)).toEqual(["Rename", "Change category"]);
    expect(sections[1]?.items.map((i) => i.label)).toEqual(["Delete list"]);
  });

  it("returns no sections for an empty item list", () => {
    expect(groupMenuItems([])).toEqual([]);
  });
});

describe("formatMenuLabel", () => {
  it("appends a typographic ellipsis only when opensDialog is true", () => {
    expect(formatMenuLabel("Rename list")).toBe("Rename list");
    expect(formatMenuLabel("Delete list", false)).toBe("Delete list");
    expect(formatMenuLabel("Delete list", true)).toBe("Delete list…");
    expect(formatMenuLabel("Delete list…", true)).toBe("Delete list…");
  });
});
