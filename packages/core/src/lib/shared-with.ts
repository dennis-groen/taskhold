export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

export function youOrFirstName(
  person: PersonSummary,
  viewerId: string,
  { midSentence = false }: { midSentence?: boolean } = {},
): string {
  if (person.id !== viewerId) return firstName(person.name);
  return midSentence ? "you" : "You";
}

export type PersonSummary = { id: string; name: string };

export function summaryOf({ id, name }: PersonSummary): PersonSummary {
  return { id, name };
}

export type Housemate = PersonSummary & { image: string | null };

export function otherHousemates(people: Housemate[], viewerId: string): Housemate[] {
  return people
    .filter((person) => person.id !== viewerId)
    .map(({ id, name, image }) => ({ id, name, image }));
}

export function namesList(names: string[]): string {
  if (names.length > 3) return `${names.slice(0, 2).join(", ")} and ${names.length - 2} others`;
  return new Intl.ListFormat("en-GB", { type: "conjunction" }).format(names);
}

export function sharedWith(otherNames: string[]): string {
  if (otherNames.length === 0) return "Just you so far";
  return `Shared with ${namesList(otherNames)}`;
}
