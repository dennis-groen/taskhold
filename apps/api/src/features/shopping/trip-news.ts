const NAMES_SHOWN = 3;
const NAME_FITS = 28;
const LIST_NAME_FITS = 24;

export function namesInWords(names: readonly string[]): string {
  const fitted = names.map((name) => shorten(name, NAME_FITS));
  if (fitted.length <= NAMES_SHOWN) return joinWithAnd(fitted);
  const more = fitted.length - NAMES_SHOWN;
  return `${fitted.slice(0, NAMES_SHOWN).join(", ")} and ${more} more`;
}

function peopleInWords(names: readonly string[]): string {
  if (names.length <= NAMES_SHOWN) return joinWithAnd(names);
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} others`;
}

function shorten(text: string, fits: number): string {
  return text.length <= fits ? text : `${text.slice(0, fits - 1).trimEnd()}…`;
}

function joinWithAnd(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

export function firstName(name: string | null | undefined): string {
  return name?.trim().split(/\s+/)[0] || "Someone";
}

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
