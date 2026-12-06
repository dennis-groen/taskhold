import { m } from "@/paraglide/messages.js";
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * How the app names someone: "You" for the viewer, otherwise their first name. Mid-sentence it's
 * "you" ("Done by you").
 */
export function youOrFirstName(
  person: PersonSummary,
  viewerId: string,
  { midSentence = false }: { midSentence?: boolean } = {},
): string {
  if (person.id !== viewerId) return firstName(person.name);
  return midSentence ? m.person_you_mid() : m.person_you();
}

/** Minimal person identity carried in rows and offline changes */
export type PersonSummary = { id: string; name: string };

/**
 * Only the id and name of `person` (a viewer may carry more), since a change is saved on the device
 * with its variables
 */
export function summaryOf({ id, name }: PersonSummary): PersonSummary {
  return { id, name };
}

/** A housemate as the "Shared with" line shows them */
export type Housemate = PersonSummary & { image: string | null };

/** Everyone except the viewer, in the order given */
export function otherHousemates(people: Housemate[], viewerId: string): Housemate[] {
  return people
    .filter((person) => person.id !== viewerId)
    .map(({ id, name, image }) => ({ id, name, image }));
}

/** "Noor", "Noor and Alex", "Noor, Alex and Jules", "Noor, Alex and 3 others" */
export function namesList(names: string[]): string {
  // Past three names the line stops being readable at a glance
  if (names.length > 3) {
    return m.names_and_others({ names: names.slice(0, 2).join(", "), count: names.length - 2 });
  }
  return new Intl.ListFormat("en-GB", { type: "conjunction" }).format(names);
}

/** "Shared with Sam" / "Shared with Sam and Bo" / "Just you so far", for headings of shared things */
export function sharedWith(otherNames: string[]): string {
  if (otherNames.length === 0) return m.shared_with_nobody();
  return m.shared_with({ names: namesList(otherNames) });
}
