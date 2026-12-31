import { BasketIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { useTickingNow } from "@taskhold/core/lib/use-ticking-now.ts";
import { cn } from "cn";

import type { Aisles } from "@taskhold/core/features/shopping/aisles.ts";
import { lastSeen } from "@taskhold/core/features/shopping/last-seen.ts";
import type { ListBoard } from "@taskhold/core/features/shopping/list-board.ts";
import type { ShoppingItem } from "@taskhold/core/features/shopping/shopping.api.ts";
import { timeOut, whoIsOut, type Shopper } from "@taskhold/core/features/shopping/shopping-trip.ts";

export function ListMeta({
  board,
  items,
  aisles,
  leftNote,
  barScrolledAway,
}: {
  board: ListBoard;
  items: readonly ShoppingItem[];
  aisles: Aisles;
  leftNote: string | null;
  barScrolledAway: boolean;
}) {
  const { left, ticked, shopping, trip } = board;
  return (
    <>
      <span>
        <b className="text-count mr-[3px] text-base">{left}</b> to get
      </span>
      {trip.others.length > 0 && !shopping ? (
        <HousematesOut others={trip.others} />
      ) : barScrolledAway && trip.others.length > 0 ? (
        <LastSeenInHeader
          others={trip.others}
          items={items}
          aisles={aisles}
          ticked={ticked.length}
        />
      ) : barScrolledAway && leftNote ? (
        <>
          <span className="sr-only">{ticked.length} ticked</span>
          <span aria-hidden className="min-w-0 truncate">
            {leftNote}
          </span>
        </>
      ) : (
        <Ticked count={ticked.length} />
      )}
    </>
  );
}

function Ticked({ count }: { count: number }) {
  return (
    <span>
      <b className="text-count mr-[3px] text-base">{count}</b> ticked
    </span>
  );
}

function HousematesOut({ others }: { others: readonly Shopper[] }) {
  const [first] = others;
  if (!first) return null;
  const who = whoIsOut(others);
  const gone = timeOut(first, Temporal.Now.instant());
  return (
    <span className="flex max-w-1/2 min-w-0 items-center gap-1.5">
      <BasketIcon aria-hidden weight="bold" className="size-4 shrink-0" />
      <span className="sr-only">
        {who} shopping, {gone.spoken}
      </span>
      <span aria-hidden className="truncate">
        {who}
      </span>
      <span aria-hidden className="shrink-0">
        · {gone.short}
      </span>
    </span>
  );
}

function LastSeenInHeader({
  others,
  items,
  aisles,
  ticked,
}: {
  others: readonly Shopper[];
  items: readonly ShoppingItem[];
  aisles: Aisles;
  ticked: number;
}) {
  const now = useTickingNow();
  const [latest] = lastSeen(others, items, aisles, now);
  if (!latest?.tick) {
    return <Ticked count={ticked} />;
  }
  const { place, minutesAgo, faded } = latest.tick;
  return (
    <>
      <span className="sr-only">{ticked} ticked</span>
      <span
        aria-hidden
        className="flex min-w-0 items-center gap-1.5 transition-opacity duration-150 motion-reduce:transition-none starting:opacity-0"
      >
        <UserAvatar name={latest.name} image={null} size="sm" className="data-[size=sm]:size-5" />
        <span className={cn("truncate", !faded && "font-bold")}>{place}</span>
        <span className="shrink-0 tabular-nums">
          · {minutesAgo === 0 ? "now" : `${minutesAgo} min`}
        </span>
        {others.length > 1 && (
          <span className="shrink-0 max-[24rem]:hidden">+{others.length - 1}</span>
        )}
      </span>
    </>
  );
}
