// What the push messages around a shopping trip say, after "is going shopping": what's new on the
// list while the shopper is out, and how the trip went once they're done (docs/features.md, Going
// shopping). Wording only, so it's tested without a database.

/** How many item names a message spells out before "and 2 more" */
const NAMES_SHOWN = 3;

/** "Oat milk", "Oat milk and eggs", "Oat milk, eggs and bread", "Oat milk, eggs, bread and 2 more" */
export function namesInWords(names: readonly string[]): string {
  if (names.length <= NAMES_SHOWN) return joinWithAnd(names);
  const more = names.length - NAMES_SHOWN;
  return `${names.slice(0, NAMES_SHOWN).join(", ")} and ${more} more`;
}

function joinWithAnd(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** The first word of a name, or "Someone" when there's none */
export function firstName(name: string | null | undefined): string {
  return name?.trim().split(/\s+/)[0] || "Someone";
}

/**
 * The shopper's message about items housemates added while they're out, oldest first:
 * "New on Groceries" / "Oat milk and eggs · from Hannah". Null when there's nothing to tell.
 */
export function newOnList(
  listName: string,
  items: readonly { name: string; addedBy: string | null }[],
): { title: string; body: string } | null {
  if (items.length === 0) return null;
  const adders = [...new Set(items.map((item) => firstName(item.addedBy)))];
  const from = adders.length <= 2 ? joinWithAnd(adders) : "your housemates";
  return {
    title: `New on ${listName}`,
    body: `${capitalise(namesInWords(items.map((item) => item.name)))} · from ${from}`,
  };
}

/**
 * The housemates' message once the shopper is done: "Sam is done shopping" / "Got 8 things.
 * Still on Groceries: oat milk." `got` counts what was ticked; `left` is what's still to get.
 */
export function doneShopping(
  shopperName: string | null | undefined,
  listName: string,
  got: number,
  left: readonly string[],
): { title: string; body: string } {
  const bought =
    got === 0 ? "Nothing ticked off." : `Got ${got} ${got === 1 ? "thing" : "things"}.`;
  const rest =
    left.length === 0
      ? `Nothing left on ${listName}.`
      : `Still on ${listName}: ${namesInWords(left)}.`;
  return {
    title: `${firstName(shopperName)} is done shopping`,
    // Nothing bought and nothing left: the trip only says the list is clear
    body: got === 0 && left.length === 0 ? rest : `${bought} ${rest}`,
  };
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
