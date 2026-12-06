import { BasketIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { firstName, type PersonSummary } from "@/lib/shared-with.ts";

import type { ShoppingItem } from "../shopping.api.ts";
import { useShoppingTrip } from "../shopping.hooks.ts";
import { addedSince, leftAgo } from "../shopping-trip.ts";
import { m } from "@/paraglide/messages.js";

/**
 * Under the list's header: the button that lets the household know you're off to the shop, and
 * while someone is out, a quiet line saying so. Starting needs a connection (see useShoppingTrip).
 */
export function ShoppingTripBar({
  listId,
  viewer,
  items,
}: {
  listId: string;
  viewer: PersonSummary;
  items: readonly ShoppingItem[];
}) {
  const { trip, mine, start, end, starting, online } = useShoppingTrip(listId, viewer);

  if (!trip) {
    return (
      <div className="px-1 pt-3">
        <Button
          variant="secondary"
          size="lg"
          className="min-h-11 w-full"
          disabled={!online || starting}
          onClick={() => void start()}
        >
          <BasketIcon aria-hidden />
          {m.shopping_going_shopping()}
        </Button>
        {!online && (
          <p className="pt-1.5 text-center text-[0.8125rem] text-muted-foreground">
            {m.shopping_connect_to_tell()}
          </p>
        )}
      </div>
    );
  }

  if (mine) {
    const added = addedSince(items, trip, viewer.id);
    return (
      <div className="flex items-center justify-between gap-3 px-1 pt-3 text-[0.9375rem] text-muted-foreground">
        <output>
          {m.shopping_youre_out()}
          {added > 0 && <> {m.shopping_added_since({ count: added })}</>}
        </output>
        <Button variant="ghost" size="sm" className="min-h-11 shrink-0" onClick={() => void end()}>
          {m.shopping_im_done()}
        </Button>
      </div>
    );
  }

  return (
    <output className="block px-1 pt-3 text-[0.9375rem] text-muted-foreground">
      {m.shopping_out_shopping({
        name: firstName(trip.shopper?.name ?? m.shopping_someone()),
        when: leftAgo(trip, Temporal.Now.instant()),
      })}
    </output>
  );
}
