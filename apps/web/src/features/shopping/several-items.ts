// Several items typed at once ("milk, bread, eggs") or pasted from a note, as one line per item.
import { isAmount, itemKey, parseEntry } from "./item-entry.ts";

/** The API's limit on a name */
const MAX_NAME = 100;
/**
 * What was typed or pasted as one line per item: "milk, bread, eggs" is three, once each. A comma
 * between digits is a decimal ("1,5 kg potatoes"), and an amount on its own belongs to the item
 * before it ("eggs, 6" is six eggs).
 */
export function splitEntries(typed: string): string[] {
  const lines = new Map<string, string>();
  let lastKey: string | null = null;
  for (const part of typed.replace(/(\D),(?=\d)/gu, "$1\n").split(/[\n;]|,(?!\d)/u)) {
    const line = part.trim();
    if (line === "") continue;
    const before = lastKey === null ? undefined : lines.get(lastKey);
    if (lastKey !== null && before !== undefined && isAmount(line)) {
      // An item with an amount already keeps it
      if (parseEntry(before).quantity === null) lines.set(lastKey, `${line} ${before}`);
      continue;
    }
    lastKey = itemKey(parseEntry(line).name);
    if (!lines.has(lastKey)) lines.set(lastKey, line.slice(0, MAX_NAME));
  }
  return [...lines.values()];
}

/**
 * Text pasted from a note, as one line for the field: each line an item, without its bullet, number
 * or tick box ("- milk", "1. milk", "[ ] milk"). Null when it's a single line, which pastes as it is.
 */
export function pastedItems(text: string): string | null {
  const lines = text
    .split(/\r?\n/u)
    .map((line) => line.replace(/^\s*(?:[-*•–]\s*)?(?:\[[ x]?\]\s*|\d+[.)]\s+)?/iu, "").trim())
    .filter((line) => line !== "");
  return lines.length > 1 ? lines.join(", ") : null;
}
