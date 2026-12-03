// When two meal names are the same meal. A household has one meal per name, so both the API (which
// keeps names unique) and the web app (which plans an existing meal for a typed name) use this.
// Imports nothing at runtime: the web app bundles it as @taskhold/api/meal-name.

/** "Crème brûlée " and "creme brulee" are the same meal */
export function mealKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
