import type { Outcome } from "./list-entry.ts";
import { m } from "@/paraglide/messages.js";

/** What the sheet says out loud after putting something on the list, or taking it back */
export function announcementFor(outcome: Outcome, listName: string): string | null {
  switch (outcome.kind) {
    case "added":
      return outcome.quantity
        ? m.shopping_added_amount_to({
            quantity: outcome.quantity,
            name: outcome.name,
            list: listName,
          })
        : m.shopping_added_to({ name: outcome.name, list: listName });
    case "unticked":
      return m.shopping_back_on({ name: outcome.item.name, list: listName });
    case "amount-set":
      return m.shopping_set_to({ name: outcome.item.name, amount: outcome.amount });
    case "already-there":
      return m.shopping_already_on({ name: outcome.item.name, list: listName });
    case "taken-off":
      return m.shopping_took_off({ name: outcome.name, list: listName });
    case "ticked-again":
      return m.shopping_ticked_again({ name: outcome.item.name });
    case "clash":
      return null;
  }
}
