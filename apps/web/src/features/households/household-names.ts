/** How long a household's name may be, as the API has it */
export const MAX_HOUSEHOLD_NAME = 60;

/**
 * Names to tap instead of typing one, from the name of the person making the household:
 * "Robin van der Berg" gives "Van der Berg household". The small words before a surname are part
 * of it; middle names aren't.
 */
export function suggestHouseholdNames(personName: string): string[] {
  const suggestions = ["Our place", "Home"];
  const words = personName.trim().split(/\s+/);
  if (words.length < 2) return suggestions;
  let start = words.length - 1;
  while (start > 1 && isSmallWord(words[start - 1] ?? "")) start--;
  const surname = words.slice(start).join(" ");
  const household = `${surname.charAt(0).toUpperCase()}${surname.slice(1)} household`;
  return household.length <= MAX_HOUSEHOLD_NAME ? [household, ...suggestions] : suggestions;
}

/** "van", "der", "de", "al": written small, unlike a middle name */
function isSmallWord(word: string): boolean {
  return word === word.toLowerCase() && word !== word.toUpperCase();
}
