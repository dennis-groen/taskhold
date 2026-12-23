import { firstName } from "@/lib/shared-with.ts";

import type { ShoppingItem } from "./shopping.api.ts";

/** "Added by Noor", when someone other than the viewer added it */
export function addedByOther(item: Pick<ShoppingItem, "addedBy">, viewerId: string): string | null {
  if (!item.addedBy || item.addedBy.id === viewerId) return null;
  return `Added by ${firstName(item.addedBy.name)}`;
}

/** "Bananas, Lemons, Oat milk and 2 more" */
export function namesOf(names: string[], shown = 3): string {
  if (names.length <= shown) return names.join(", ");
  return `${names.slice(0, shown).join(", ")} and ${names.length - shown} more`;
}
