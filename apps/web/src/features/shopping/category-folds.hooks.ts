import { useState } from "react";

import type { Category } from "./categories.ts";
import { cardFold, foldCards, tapCard, type CategoryFolds } from "./category-folds.ts";
import type { ShoppingItem } from "./shopping.api.ts";

/**
 * Which category cards on a list are folded (see category-folds.ts), kept up with the list's
 * sections and whether this device is quiet (no tick still settling).
 */
export function useCategoryFolds(
  listId: string,
  sections: readonly { category: Category | null; items: readonly ShoppingItem[] }[],
  quiet: boolean,
) {
  const [state, setState] = useState<CategoryFolds | null>(null);
  // Worked out while rendering, so a list opened with all-ticked cards starts folded with no flash
  const folds = foldCards(state, listId, sections, quiet);
  if (folds !== state) setState(folds);

  return {
    isFolded: (category: Category | null) => cardFold(folds, category).folded,
    canFold: (category: Category | null) => cardFold(folds, category).canFold,
    toggle: (category: Category) =>
      setState((prev) => tapCard(foldCards(prev, listId, sections, quiet), category)),
  };
}
