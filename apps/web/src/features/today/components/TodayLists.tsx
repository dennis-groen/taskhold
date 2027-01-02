import { Link } from "@tanstack/react-router";

import { CaretRightIcon } from "@/components/icons.ts";
import { GroupHeading } from "@/components/layout/Group.tsx";

export type TodayList = { id: string; name: string; toGet: number };

const MAX_LISTS = 4;

const ROW =
  "flex min-h-13 items-center gap-2.5 rounded-lg px-4 py-1.5 outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/60";

export function TodayLists({ lists }: { lists: TodayList[] }) {
  if (lists.length === 0) return null;
  return (
    <section aria-labelledby="today-lists">
      <GroupHeading id="today-lists">Lists</GroupHeading>
      <ul className="card-group [&>li+li]:before:absolute [&>li+li]:before:top-0 [&>li+li]:before:right-0 [&>li+li]:before:left-4 [&>li+li]:before:h-px [&>li+li]:before:bg-border">
        {lists.slice(0, MAX_LISTS).map((list) => (
          <li key={list.id} className="relative">
            <Link to="/lists/$listId" params={{ listId: list.id }} className={ROW}>
              <span className="min-w-[45%] flex-1 truncate text-[1.0625rem] font-[560]">
                {list.name}
              </span>
              <span className="min-w-0 text-right text-sm text-muted-foreground">
                {list.toGet > 0 ? (
                  <>
                    <b className="text-count text-(--shop-fg)">{list.toGet}</b> to get
                  </>
                ) : (
                  "Nothing to get"
                )}
              </span>
              <Chevron />
            </Link>
          </li>
        ))}
        {lists.length > MAX_LISTS && (
          <li className="relative">
            <Link to="/lists" className={ROW}>
              <span className="flex-1 text-[0.9375rem] font-[650] text-(--shop-fg)">
                All {lists.length} lists
              </span>
              <Chevron />
            </Link>
          </li>
        )}
      </ul>
    </section>
  );
}

function Chevron() {
  return (
    <CaretRightIcon aria-hidden weight="bold" className="size-3.5 shrink-0 text-muted-foreground" />
  );
}
