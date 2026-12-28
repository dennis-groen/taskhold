import { UserAvatar } from "@/components/UserAvatar.tsx";
import { useTickingNow } from "@/lib/use-ticking-now.ts";
import { cn } from "cn";

import type { Aisles } from "../aisles.ts";
import { agoInWords, lastSeen, seenInWords } from "../last-seen.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import type { Shopper } from "../shopping-trip.ts";

type Seen = {
  others: readonly Shopper[];
  items: readonly ShoppingItem[];
  aisles: Aisles;
};

/**
 * Where the others on your trip last ticked something, a line each, so you can find each other. The
 * place is what you look for, so it's the strongest thing on the line, and wraps before it's cut;
 * with large text the time goes under it. Not a live region: it changes with every tick, and would talk over yours.
 */
export function LastSeenLines({ others, items, aisles }: Seen) {
  const now = useTickingNow();
  return (
    <ul aria-label="Out with you" className="flex flex-col gap-2 pt-2.5">
      {lastSeen(others, items, aisles, now).map((seen) => (
        <li key={seen.id} className="flex gap-3">
          <span className="sr-only">{seenInWords(seen)}</span>
          <span aria-hidden className="grid w-9 shrink-0 justify-items-center">
            <UserAvatar name={seen.name} image={null} size="sm" />
          </span>
          <span
            aria-hidden
            className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 text-[0.9375rem] leading-6"
          >
            {seen.tick ? (
              <>
                <span className="line-clamp-2 min-w-0 flex-1 basis-36 text-muted-foreground">
                  <span className="inline-block max-w-[12ch] truncate align-bottom">
                    {seen.name}
                  </span>
                  {"\u00a0· "}
                  <span
                    className={cn(
                      "transition-colors duration-300 motion-reduce:transition-none",
                      seen.tick.faded ? "font-medium" : "font-semibold text-foreground",
                    )}
                  >
                    {seen.tick.place}
                  </span>
                </span>
                <span className="shrink-0 text-[0.8125rem] text-muted-foreground tabular-nums">
                  {agoInWords(seen.tick.minutesAgo)}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">{seenInWords(seen)}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
