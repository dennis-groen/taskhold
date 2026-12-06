import type { Icon } from "@/components/icons.ts";
import { m } from "@/paraglide/messages.js";

/**
 * Semantic groups for menu actions, in their fixed display order. Non-empty groups are separated
 * by a divider automatically, and items in `danger` get destructive styling.
 */
export const MORE_MENU_GROUPS = ["open", "edit", "create", "move", "copy", "danger"] as const;

export type MoreMenuGroup = (typeof MORE_MENU_GROUPS)[number];

export type MoreMenuItem = {
  /** Semantic group: controls ordering, separator placement, and danger styling */
  group: MoreMenuGroup;
  label: string;
  icon: Icon;
  onSelect: () => void;
  /** Opens a confirmation dialog or follow-up modal: appends an ellipsis ("…") to the label */
  opensDialog?: boolean;
  disabled?: boolean;
};

/** Groups menu items in canonical `MORE_MENU_GROUPS` order, omitting empty groups. */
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

/** Appends a typographic ellipsis ("…") when an action opens a dialog before acting. */
export function formatMenuLabel(label: string, opensDialog?: boolean): string {
  if (!opensDialog || label.endsWith("…")) return label;
  return m.menu_opens_dialog({ label });
}
