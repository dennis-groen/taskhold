import type { Category } from "./categories.ts";
import type { ShoppingItem } from "./shopping.api.ts";

/**
 * Which category cards on a shopping list are folded to their header. A value: each function
 * returns the next one. Callers only pass it back in; what's inside is this module's business.
 */
export type CategoryFolds = {
  readonly listId: string;
  /** Cards with a category whose items are all ticked, as last worked out */
  readonly allTicked: ReadonlySet<Category>;
  /** All-ticked cards folded to their header */
  readonly folded: ReadonlySet<Category>;
  /** All-ticked cards the shopper tapped open to peek inside */
  readonly peeked: ReadonlySet<Category>;
};

type Card = { category: Category | null; items: readonly ShoppingItem[] };

/**
 * The folds for `sections` of `listId`, carried on from `previous`. Returns `previous` itself when
 * nothing changed.
 *
 * A list opened (or switched to) with all-ticked cards starts with them folded, so there's no
 * flash. After that, a card unfolds the moment an item in it is unticked or added (even mid-tap),
 * and a peek is forgotten once the card is no longer all ticked. Newly all-ticked cards only fold
 * once this device is quiet (no tick still settling), so a housemate finishing another aisle never
 * moves rows under your thumb.
 */
export function foldCards(
  previous: CategoryFolds | null,
  listId: string,
  sections: readonly Card[],
  quiet: boolean,
): CategoryFolds {
  const allTicked = allTickedOf(sections);
  const current =
    previous?.listId === listId
      ? previous
      : { listId, allTicked, folded: allTicked, peeked: new Set<Category>() };
  const peeked = new Set([...current.peeked].filter((category) => allTicked.has(category)));
  const candidates = quiet ? allTicked : current.folded;
  const folded = new Set(
    [...candidates].filter((category) => allTicked.has(category) && !peeked.has(category)),
  );
  if (
    previous &&
    previous.listId === listId &&
    sameCategories(previous.allTicked, allTicked) &&
    sameCategories(previous.folded, folded) &&
    sameCategories(previous.peeked, peeked)
  ) {
    return previous;
  }
  return { listId, allTicked, folded, peeked };
}

/** A tap on a card's header: opens a folded card for a peek, or folds a peeked one that's still all ticked */
export function tapCard(folds: CategoryFolds, category: Category): CategoryFolds {
  const folded = new Set(folds.folded);
  const peeked = new Set(folds.peeked);
  if (folded.has(category)) {
    folded.delete(category);
    peeked.add(category);
  } else {
    peeked.delete(category);
    if (folds.allTicked.has(category)) folded.add(category);
  }
  return { ...folds, folded, peeked };
}

/**
 * What a card's header shows: whether it's folded, and whether it has the fold control (when
 * folded, or when all ticked and open for a peek). The headerless card never folds.
 */
export function cardFold(
  folds: CategoryFolds,
  category: Category | null,
): { folded: boolean; canFold: boolean } {
  if (category === null) return { folded: false, canFold: false };
  const folded = folds.folded.has(category);
  return {
    folded,
    canFold: folded || (folds.allTicked.has(category) && folds.peeked.has(category)),
  };
}

/** Cards that have a category and items, every one of them ticked */
function allTickedOf(sections: readonly Card[]): ReadonlySet<Category> {
  return new Set(
    sections.flatMap(({ category, items }) =>
      category !== null && items.length > 0 && items.every((item) => item.checked)
        ? [category]
        : [],
    ),
  );
}

function sameCategories(a: ReadonlySet<Category>, b: ReadonlySet<Category>): boolean {
  return a.size === b.size && [...a].every((category) => b.has(category));
}
