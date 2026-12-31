const MAX_LENGTH = 20;

const LEADING_COUNT = /^(\d+)(?!\d)(?![.,]\d)(.*)$/s;

const MEASURE = /^\s*(?:k?g|gr|mg|grams?|kilos?|[mcd]?l|lit(?:er|re)s?|oz|lbs?|gal|pt|cups?)\b/i;

export function stepQuantity(value: string, by: 1 | -1): string | null {
  const trimmed = value.trim();
  if (trimmed === "") return by === 1 ? "2" : null;

  const match = LEADING_COUNT.exec(trimmed);
  if (!match) return null;
  const rest = match[2] ?? "";
  if (MEASURE.test(rest)) return null;
  const count = Number(match[1]) + by;
  if (count < 1) return "";
  const next = `${count}${rest}`;
  return next.length <= MAX_LENGTH ? next : null;
}
