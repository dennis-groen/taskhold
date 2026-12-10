// The supermarket aisles a shopping list sorts its items into. Both apps need them: the API checks
// what's stored against them, and the web app sorts by them (as @taskhold/api/shopping-aisles).
// Imports nothing at runtime.

/** In the order you'd walk past them in a typical supermarket */
export const AISLES = [
  "Produce",
  "Bakery",
  "Meat & Fish",
  "Dairy & Eggs",
  "Pantry",
  "Frozen",
  "Snacks & Sweets",
  "Drinks",
  "Household",
  "Personal care",
  "Other",
] as const;

export type Aisle = (typeof AISLES)[number];

/** A stored value that names an aisle. Rows from before an aisle was renamed don't. */
export function isAisle(value: string): value is Aisle {
  return (AISLES as readonly string[]).includes(value);
}
