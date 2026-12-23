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
 * one. A line without an amount counts as one beside a plain count ("onion" and "2 onions" are 3).
 * Beside only amounts with a unit it adds nothing: "butter" and "200 g butter" are 200 g.
 */
export function addAmounts(amounts: readonly (string | null)[]): string | null {
  const parts = amounts.map((amount) => (amount === null ? null : partOf(amount)));
  const counted = parts.some((part) => part?.unit === "");
  const byUnit = new Map<string, Part[]>();
  for (const given of parts) {
    const part = given ?? (counted ? partOf("1") : null);
    if (part) byUnit.set(part.unit, [...(byUnit.get(part.unit) ?? []), part]);
  }
  return byUnit.size === 0 ? null : [...byUnit.values()].map(sumOf).join(" + ");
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

/**
 * Whether an item listed with `listed` is enough for `needed`: at least as much in every unit
 * needed. An item without an amount is one. False too when the units can't be compared.
 */
export function coversAmount(listed: string | null, needed: string): boolean {
  const has = countsByUnit(listed?.trim() || "1");
  return [...countsByUnit(needed)].every(([unit, count]) => {
    const there = has.get(unit);
    // Words without a number ("a few") are only enough for the same words
    return there !== undefined && (Number.isNaN(count) || there >= count);
  });
}

function countsByUnit(amount: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { unit, count } of amount.split("+").map(partOf)) {
    counts.set(unit, (counts.get(unit) ?? 0) + count);
  }
  return counts;
}
