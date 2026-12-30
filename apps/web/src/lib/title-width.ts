const NARROW = /[fijlrtI1'’.,]/;
const WIDE = /[mwMW]/;
const letterWidth = (letter: string) =>
  NARROW.test(letter) ? 0.48 : WIDE.test(letter) ? 1.2 : /\p{Lu}/u.test(letter) ? 0.98 : 0.78;

export function longestWordEms(title: string): number {
  const words = title.match(/[^\s-]+-?/g) ?? [];
  return Math.max(
    1,
    ...words.map((word) => Array.from(word).reduce((sum, letter) => sum + letterWidth(letter), 0)),
  );
}
