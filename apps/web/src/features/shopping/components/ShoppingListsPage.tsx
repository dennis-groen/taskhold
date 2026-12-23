import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { BasketIcon, CaretRightIcon, PlusIcon } from "@/components/icons.ts";
import { AreaHeader, Count, ProgressRing } from "@/components/layout/AreaHeader.tsx";
import { SharedWithLine } from "@/components/SharedWithLine.tsx";
import { Button } from "@/components/ui/button";
import type { Housemate } from "@/lib/shared-with.ts";

import { useBuyAgainChips } from "../buy-again-chips.hooks.ts";
import type { ListPreview } from "../list-preview.ts";
import type { ShoppingListSummary } from "../shopping.api.ts";
import { useBuyAgainHistoryCount, useListPreviews, useManageLists } from "../shopping.hooks.ts";
import { listsQuery } from "../shopping.queries.ts";
import { BuyAgainChips } from "./BuyAgainChips.tsx";
import { BuyAgainSheet } from "./BuyAgainSheet.tsx";
import { ListMenu } from "./ListMenu.tsx";
import { ListPicker } from "./ListPicker.tsx";
import { PantryScene } from "./PantryScene.tsx";

const householdRoute = getRouteApi("/_household");

/** Lists most households keep, offered while there are none yet */
const STARTERS = [
  { name: "Groceries", hint: "The weekly shop" },
  { name: "Hardware store", hint: "Screws, bulbs, batteries" },
  { name: "Pharmacy", hint: "Plasters, paracetamol" },
  { name: "Market", hint: "Fruit, veg, flowers" },
  { name: "Corner shop", hint: "When something runs out" },
  { name: "Party", hint: "For the next birthday" },
];

/**
 * What a list has on it, on one line cut off where the row ends: "Avocados, Bananas, Lemons…".
 * How many there are is the ring's to say.
 */
function Contents({
  itemCount,
  openCount,
  preview,
}: {
  itemCount: number;
  openCount: number;
  preview: ListPreview | undefined;
}) {
  if (itemCount === 0) return <>Nothing on it yet</>;
  if (openCount === 0) return <>All in the basket</>;
  // Not on this device yet
  if (!preview || preview.next.length === 0) {
    return (
      <>
        {itemCount} {itemCount === 1 ? "item" : "items"}
      </>
    );
  }
  return (
    <>
      {preview.next.join(", ")}
      {preview.more > 0 && ` and ${preview.more} more`}
    </>
  );
}

/** All of the household's shopping lists, and the regulars to put back on one */
export function ShoppingListsPage({ otherMembers }: { otherMembers: Housemate[] }) {
  const { data: lists } = useSuspenseQuery(listsQuery());
  const { user } = householdRoute.useRouteContext();
  const previews = useListPreviews(lists, user.id);
  const toGet = lists.reduce((sum, list) => sum + list.openCount, 0);

  return (
    <>
      <AreaHeader
        title="Shopping"
        right={<SharedWithLine otherMembers={otherMembers} onSlab />}
        meta={
          lists.length === 0 ? (
            <>
              <Count value={0}>lists</Count>
              <span>Nothing to get yet</span>
            </>
          ) : (
            <>
              <Count value={lists.length}>{lists.length === 1 ? "list" : "lists"}</Count>
              <Count value={toGet}>to get</Count>
            </>
          )
        }
        scene={<PantryScene toGet={toGet} />}
      />

      {lists.length === 0 ? (
        <Starters />
      ) : (
        <>
          <ul className="mt-4 card-group">
            {lists.map((list, index) => (
              <ListRow
                key={list.id}
                list={list}
                preview={previews.get(list.id)}
                first={index === 0}
              />
            ))}
          </ul>
          <BuyAgainSection lists={lists} />
        </>
      )}
    </>
  );
}

/**
 * A list: its name and what's on it open it, the ring says how much is left, and the ⋯ beside it
 * renames or deletes it. Someone out shopping for it is said in the area's colour.
 */
function ListRow({
  list,
  preview,
  first,
}: {
  list: ShoppingListSummary;
  preview: ListPreview | undefined;
  first: boolean;
}) {
  return (
    <li className="relative flex items-center gap-1 pr-2">
      {!first && <span aria-hidden className="absolute inset-x-0 top-0 ml-5 h-px bg-border" />}
      <Link
        to="/lists/$listId"
        params={{ listId: list.id }}
        className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-5 outline-none transition-colors duration-150 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/70 lg:rounded-2xl"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xl font-bold tracking-[-0.01em]">{list.name}</span>
          {preview?.trip && (
            <span className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-area-fg">
              <BasketIcon aria-hidden weight="bold" className="size-4 shrink-0" />
              <span className="truncate">{preview.trip}</span>
            </span>
          )}
          <span className="mt-0.5 block truncate text-sm text-muted-foreground">
            <Contents itemCount={list.itemCount} openCount={list.openCount} preview={preview} />
          </span>
        </span>
        <ProgressRing done={list.itemCount - list.openCount} total={list.itemCount} />
      </Link>
      <ListMenu list={{ id: list.id, name: list.name, itemCount: list.itemCount }} />
    </li>
  );
}

/**
 * "Buy again" on the overview: the household's regulars as chips, put back on the list chosen
 * above them with one tap.
 */
function BuyAgainSection({ lists }: { lists: ShoppingListSummary[] }) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  const target = lists.find((list) => list.id === pickedId) ?? lists[0];
  const historyCount = useBuyAgainHistoryCount();

  if (!target || historyCount === 0) return null;
  return <BuyAgainForList target={target} lists={lists} onPick={setPickedId} />;
}

/** Buy again chips for the list picked above them */
function BuyAgainForList({
  target,
  lists,
  onPick,
}: {
  target: ShoppingListSummary;
  lists: ShoppingListSummary[];
  onPick: (listId: string) => void;
}) {
  const { user } = householdRoute.useRouteContext();
  const [restockOpen, setRestockOpen] = useState(false);
  const chipRow = useBuyAgainChips(target.id, user);

  return (
    <section aria-labelledby="buy-again-heading" className="mt-8">
      <div className="flex items-center justify-between gap-3 pb-3">
        <div className="flex items-center gap-2">
          <h2 id="buy-again-heading" className="text-sm font-[750]">
            Buy again
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setRestockOpen(true)}
            className="h-9 gap-0.5 rounded-full px-2.5 text-xs font-[700] text-area-fg after:-inset-y-1.5"
          >
            <span>See all</span>
            <CaretRightIcon aria-hidden weight="bold" className="size-3" />
          </Button>
        </div>
        <ListPicker lists={lists} value={target.id} onChange={onPick} />
      </div>
      {chipRow.chips.length > 0 ? (
        <BuyAgainChips
          chips={chipRow.chips}
          label={chipRow.label}
          onTap={(name) => {
            chipRow.tap(name);
          }}
          toggles={chipRow.toggles}
          className="-mx-4 -my-1 px-4 sm:-mx-6 sm:px-6 lg:-mx-1 lg:px-1"
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          Nothing running low for {target.name} right now.{" "}
          <button
            type="button"
            onClick={() => setRestockOpen(true)}
            className="font-semibold text-area-fg underline-offset-4 hover:underline"
          >
            Browse past buys
          </button>
        </p>
      )}
      <BuyAgainSheet
        open={restockOpen}
        onOpenChange={setRestockOpen}
        listId={target.id}
        listName={target.name}
        viewer={user}
      />
    </section>
  );
}

/** No lists yet: one tap starts a common one and opens it */
function Starters() {
  const navigate = useNavigate();
  const { create } = useManageLists();

  return (
    <section aria-labelledby="starters-heading" className="mt-6">
      <h2 id="starters-heading" className="text-[1.375rem] font-[800] tracking-[-0.01em]">
        Start your first list
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Pick one to begin, or type a name in the field below.
      </p>
      <ul className="mt-3 card-group">
        {STARTERS.map((starter, index) => (
          <li key={starter.name} className="relative">
            {index > 0 && (
              <span aria-hidden className="absolute inset-x-0 top-0 ml-5 h-px bg-border" />
            )}
            <button
              type="button"
              onClick={() => {
                const listId = create(starter.name);
                void navigate({ to: "/lists/$listId", params: { listId } });
              }}
              className="group/starter flex w-full items-center gap-3 py-3 pr-4 pl-5 text-left outline-none transition-colors duration-150 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/70 lg:rounded-2xl"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[1.0625rem] font-bold">{starter.name}</span>
                <span className="block text-sm text-muted-foreground">{starter.hint}</span>
              </span>
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-area-tint text-area-fg transition-transform duration-150 ease-(--ease-out) group-active/starter:scale-[0.92] motion-reduce:group-active/starter:scale-100"
              >
                <PlusIcon weight="bold" className="size-5" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
