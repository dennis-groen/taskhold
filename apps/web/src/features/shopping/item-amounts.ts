// Adding up the amounts of one thing from several lines ("2 onions" for one meal, "1 onion" for
// another), so none is lost: plain counts add up, amounts in the same unit add up, and anything
// else stays side by side ("2 + 200 g"). Nothing is converted: 1 kg and 200 g stay apart.

/** The API's limit on a quantity */
const MAX_LENGTH = 20;

const AMOUNT = /^(\d+(?:[.,]\d+)?|[½¼¾])\s*(.*)$/su;
const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75 };

/** Units written differently for one and for more, so "1 tin" and "2 tins" make "3 tins" */
const PLURALS = new Map(
  [
    "pack",
    "packet",
    "bag",
    "tin",
    "can",
    "bottle",
    "jar",
    "carton",
    "tub",
    "head",
    "piece",
    "roll",
    "slice",
    "bar",
    "gram",
    "kilo",
    "litre",
    "liter",
    "lb",
  ].map((unit) => [unit, `${unit}s`]),
)
  .set("box", "boxes")
  .set("bunch", "bunches")
  .set("loaf", "loaves");
const SINGULARS = new Map([...PLURALS].map(([one, more]) => [more, one]));

type Part = { count: number; unit: string; written: string };

function partOf(amount: string): Part {
  const written = amount.trim();
  const match = AMOUNT.exec(written);
  // Not a number and a unit ("a few"): the same words are the same amount, once
  if (!match?.[1]) return { count: Number.NaN, unit: written.toLowerCase(), written };
  const unit = (match[2] ?? "").toLowerCase().replace(/\.$/, "").trim();
  return {
    count: FRACTIONS[match[1]] ?? Number(match[1].replace(",", ".")),
    unit: SINGULARS.get(unit) ?? unit,
    written,
  };
}

/**
 * The amounts of one thing together, as they'd be written on a list, or null when no line gives
 * one. Beside a line that does, a line without an amount counts as one, as an item without an
 * amount means on a list.
 */
export function addAmounts(amounts: readonly (string | null)[]): string | null {
  if (amounts.every((amount) => amount === null)) return null;
  const byUnit = new Map<string, Part[]>();
  for (const amount of amounts) {
    const part = partOf(amount ?? "1");
    byUnit.set(part.unit, [...(byUnit.get(part.unit) ?? []), part]);
  }
  return [...byUnit.values()].map(sumOf).join(" + ");
}

/** Parts in one unit as one amount; a single one stays as it was written */
function sumOf(parts: readonly Part[]): string {
  const [first] = parts;
  if (!first) return "";
  if (parts.length === 1 || Number.isNaN(first.count)) return first.written;
  const total = Math.round(parts.reduce((sum, part) => sum + part.count, 0) * 1000) / 1000;
  const comma = parts.some((part) => part.written.includes(","));
  const count = comma ? String(total).replace(".", ",") : String(total);
  const unit = total > 1 ? (PLURALS.get(first.unit) ?? first.unit) : first.unit;
  return unit ? `${count} ${unit}` : count;
}

/** As much of an amount as an item can hold: whole parts of it, never half of one */
export function fitAmount(amount: string): string {
  if (amount.length <= MAX_LENGTH) return amount;
  const tight = amount.replaceAll(" + ", "+");
  if (tight.length <= MAX_LENGTH) return tight;
  const parts = amount.split(" + ");
  while (parts.length > 1 && parts.join(" + ").length > MAX_LENGTH) parts.pop();
  return parts.join(" + ").slice(0, MAX_LENGTH);
}

/** Whether two amounts say the same: "500g" and "500 g", and nothing and "1" */
export function sameAmount(a: string | null, b: string | null): boolean {
  return canonical(a) === canonical(b);
}

function canonical(amount: string | null): string {
  return (amount?.trim() || "1")
    .split("+")
    .map((part) => partOf(part))
    .map(({ count, unit }) => `${count} ${unit}`)
    .toSorted()
    .join("+");
}
