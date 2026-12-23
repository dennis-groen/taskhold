// How wide the big slab title sets each letter, rounded up, in ems (`text-title`: the wide cut at
// its heaviest). Rounded up, because a guess too narrow breaks a word in half.
const NARROW = /[fijlrtI1'’.,]/;
const WIDE = /[mwMW]/;
const letterWidth = (letter: string) =>
  NARROW.test(letter) ? 0.48 : WIDE.test(letter) ? 1.2 : /\p{Lu}/u.test(letter) ? 0.98 : 0.78;

/** How wide a title's longest word is, in ems of its own size: what has to fit on one line */
export function longestWordEms(title: string): number {
  // A line may end after a hyphen
  const words = title.match(/[^\s-]+-?/g) ?? [];
  return Math.max(
    1,
    ...words.map((word) => Array.from(word).reduce((sum, letter) => sum + letterWidth(letter), 0)),
  );
}
