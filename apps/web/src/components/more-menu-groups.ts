import type { Icon } from "@/components/icons.ts";

export const MORE_MENU_GROUPS = ["open", "edit", "create", "move", "copy", "danger"] as const;

export type MoreMenuGroup = (typeof MORE_MENU_GROUPS)[number];

export type MoreMenuItem = {
  group: MoreMenuGroup;
  label: string;
  icon: Icon;
  onSelect: () => void;
  opensDialog?: boolean;
  disabled?: boolean;
};

export function groupMenuItems(items: readonly MoreMenuItem[]): {
  group: MoreMenuGroup;
  items: MoreMenuItem[];
}[] {
  const buckets = new Map<MoreMenuGroup, MoreMenuItem[]>();
  for (const item of items) {
    const list = buckets.get(item.group);
    if (list) list.push(item);
    else buckets.set(item.group, [item]);
  }
  const sections: { group: MoreMenuGroup; items: MoreMenuItem[] }[] = [];
  for (const group of MORE_MENU_GROUPS) {
    const groupItems = buckets.get(group);
    if (groupItems && groupItems.length > 0) {
      sections.push({ group, items: groupItems });
    }
  }
  return sections;
}

export function formatMenuLabel(label: string, opensDialog?: boolean): string {
  if (!opensDialog || label.endsWith("…")) return label;
  return `${label}…`;
}
