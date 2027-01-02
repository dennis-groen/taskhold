import { isAmount, itemKey, parseEntry } from "./item-entry.ts";

const MAX_NAME = 100;
export const MAX_TYPED = 1_000;

export function splitEntries(typed: string): string[] {
  const lines = new Map<string, string>();
  let lastKey: string | null = null;
  for (const part of typed.replace(/(\D),(?=\d)/gu, "$1\n").split(/[\n;]|,(?!\d)/u)) {
    const line = part.trim();
    if (line === "") continue;
    const before = lastKey === null ? undefined : lines.get(lastKey);
    if (lastKey !== null && before !== undefined && isAmount(line)) {
      if (parseEntry(before).quantity === null) lines.set(lastKey, `${line} ${before}`);
      continue;
    }
    lastKey = itemKey(parseEntry(line).name);
    if (!lines.has(lastKey)) lines.set(lastKey, line.slice(0, MAX_NAME));
  }
  return [...lines.values()];
}

export function pastedItems(text: string): string | null {
  const lines = text
    .split(/\r?\n/u)
    .map((line) => line.replace(/^\s*(?:[-*•–]\s*)?(?:\[[ x]?\]\s*|\d+[.)]\s+)?/iu, "").trim())
    .filter((line) => line !== "");
  return lines.length > 1 ? lines.join(", ") : null;
}

export function withPasted(
  { value, from, to }: { value: string; from: number | null; to: number | null },
  pasted: string,
): string | null {
  const lines = pastedItems(pasted);
  if (lines === null) return null;
  const before = value.slice(0, from ?? value.length);
  return (before + lines + value.slice(to ?? value.length)).slice(0, MAX_TYPED);
}
