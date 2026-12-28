// What the push messages around a shopping trip say, after "is going shopping": what's new on the
// list while the shopper is out, and how the trip went once they're done (docs/features.md, Going
// shopping). Wording only, so it's tested without a database.

/** How many item names a message spells out before "and 2 more" */
const NAMES_SHOWN = 3;
// Lock screens give a title one line and a body two, so long names are cut short with "…"
const NAME_FITS = 28;
const LIST_NAME_FITS = 24;

/** "Oat milk", "Oat milk and eggs", "Oat milk, eggs and bread", "Oat milk, eggs, bread and 2 more" */
export function namesInWords(names: readonly string[]): string {
  const fitted = names.map((name) => shorten(name, NAME_FITS));
  if (fitted.length <= NAMES_SHOWN) return joinWithAnd(fitted);
  const more = fitted.length - NAMES_SHOWN;
  return `${fitted.slice(0, NAMES_SHOWN).join(", ")} and ${more} more`;
}

/** "Sam", "Sam and Noor", "Sam, Noor and Kim", "Sam, Noor and 2 others", as the app says it */
function peopleInWords(names: readonly string[]): string {
  if (names.length <= NAMES_SHOWN) return joinWithAnd(names);
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} others`;
}

/** The text, or its start and "…" when it's longer than `fits` characters */
function shorten(text: string, fits: number): string {
  return text.length <= fits ? text : `${text.slice(0, fits - 1).trimEnd()}…`;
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
    title: `New on ${shorten(listName, LIST_NAME_FITS)}`,
    body: `${capitalise(namesInWords(items.map((item) => item.name)))} · from ${from}`,
  };
}

/**
 * The housemates' message once a trip is over: what's still to get comes first, so it survives a
 * lock screen cutting the body short. `shoppers` is everyone who was on it, `got` counts what they
 * ticked on it, and `left` is what's still on the list.
 */
export function doneShopping(
  shoppers: readonly string[],
  listName: string,
  got: number,
  left: readonly string[],
): { title: string; body: string } {
  const list = shorten(listName, LIST_NAME_FITS);
  const things = `${got} ${got === 1 ? "thing" : "things"}`;
  let body: string;
  if (left.length === 0) {
    body =
      got === 0
        ? `Nothing left on ${list}.`
        : `Got ${got === 1 ? "the 1 thing" : `all ${things}`} on ${list}.`;
  } else {
    const still = `Still on ${list}: ${namesInWords(left)}.`;
    body = got === 0 ? still : `${still} Got ${things}.`;
  }
  const names = peopleInWords(shoppers.length > 0 ? shoppers.map(firstName) : [firstName(null)]);
  return { title: `${names} ${shoppers.length > 1 ? "are" : "is"} done shopping`, body };
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
