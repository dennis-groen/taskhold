export const MAX_HOUSEHOLD_NAME = 60;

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

function isSmallWord(word: string): boolean {
  return word === word.toLowerCase() && word !== word.toUpperCase();
}
