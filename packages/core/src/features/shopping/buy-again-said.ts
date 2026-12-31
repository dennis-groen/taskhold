import type { Outcome } from "./list-entry.ts";

export function announcementFor(outcome: Outcome, listName: string): string | null {
  switch (outcome.kind) {
    case "added":
      return `Added ${outcome.quantity ? `${outcome.quantity} ` : ""}${outcome.name} to ${listName}`;
    case "unticked":
      return `${outcome.item.name} is back on ${listName}`;
    case "amount-set":
      return `${outcome.item.name} set to ${outcome.amount}`;
    case "already-there":
      return `${outcome.item.name} is already on ${listName}`;
    case "taken-off":
      return `Took ${outcome.name} off ${listName}`;
    case "ticked-again":
      return `${outcome.item.name} ticked off again`;
    case "clash":
      return null;
  }
}
