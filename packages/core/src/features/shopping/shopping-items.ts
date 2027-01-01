import { firstName, youOrFirstName } from "../../lib/shared-with.ts";

import type { ShoppingItem } from "./shopping.api.ts";

export function addedByOther(item: Pick<ShoppingItem, "addedBy">, viewerId: string): string | null {
  if (!item.addedBy || item.addedBy.id === viewerId) return null;
  return `Added by ${firstName(item.addedBy.name)}`;
}

export function tickedByline(
  { checked, checkedBy }: Pick<ShoppingItem, "checked" | "checkedBy">,
  viewerId: string,
  { unsynced }: { unsynced: boolean },
): string | null {
  if (!checked || !checkedBy) return null;
  const by = youOrFirstName(checkedBy, viewerId, { midSentence: true });
  return `Ticked by ${by}${unsynced ? ", not synced yet" : ""}`;
}

export function namesOf(names: string[], shown = 3): string {
  if (names.length <= shown) return names.join(", ");
  return `${names.slice(0, shown).join(", ")} and ${names.length - shown} more`;
}
