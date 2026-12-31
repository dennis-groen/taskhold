const MAX_LENGTH = 20;

const AMOUNT = /^(\d+(?:[.,]\d+)?|[½¼¾])\s*(.*)$/su;
const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75 };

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
  if (!match?.[1]) return { count: Number.NaN, unit: written.toLowerCase(), written };
  const unit = (match[2] ?? "").toLowerCase().replace(/\.$/, "").trim();
  return {
    count: FRACTIONS[match[1]] ?? Number(match[1].replace(",", ".")),
    unit: SINGULARS.get(unit) ?? unit,
    written,
  };
}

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

export function fitAmount(amount: string): string {
  if (amount.length <= MAX_LENGTH) return amount;
  const tight = amount.replaceAll(" + ", "+");
  if (tight.length <= MAX_LENGTH) return tight;
  const parts = amount.split(" + ");
  while (parts.length > 1 && parts.join(" + ").length > MAX_LENGTH) parts.pop();
  return parts.join(" + ").slice(0, MAX_LENGTH);
}

export function coversAmount(listed: string | null, needed: string): boolean {
  const has = countsByUnit(listed?.trim() || "1");
  return [...countsByUnit(needed)].every(([unit, count]) => {
    const there = has.get(unit);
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
