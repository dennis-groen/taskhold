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

export function isAisle(value: string): value is Aisle {
  return (AISLES as readonly string[]).includes(value);
}
