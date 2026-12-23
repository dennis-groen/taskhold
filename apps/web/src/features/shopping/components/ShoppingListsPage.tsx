import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { BasketIcon, CaretRightIcon, PlusIcon } from "@/components/icons.ts";
import { AreaHeader, Count, ProgressRing } from "@/components/layout/AreaHeader.tsx";
import { SheetContent, SheetHeader } from "@/components/layout/Sheet.tsx";
import { SharedWithLine } from "@/components/SharedWithLine.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { formFocusTarget } from "@/lib/form-focus.ts";
import type { Housemate } from "@/lib/shared-with.ts";

import { useBuyAgainChips } from "../buy-again-chips.hooks.ts";
import type { ListPreview } from "../list-preview.ts";
import { LOAD_AHEAD } from "../lists-ahead.ts";
import type { ShoppingListSummary } from "../shopping.api.ts";
import {
  useAddTarget,
  useBuyAgainHistoryCount,
  useListPreview,
  useManageLists,
} from "../shopping.hooks.ts";
import { listsQuery } from "../shopping.queries.ts";
import { BuyAgainChips } from "./BuyAgainChips.tsx";
import { BuyAgainSheet } from "./BuyAgainSheet.tsx";
import { DockCardRoom } from "./DockCard.tsx";
import { ListMenu } from "./ListMenu.tsx";
import { ListNameForm } from "./ListNameForm.tsx";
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
              <ListRow key={list.id} list={list} index={index} />
            ))}
            <NewListRow />
          </ul>
          <BuyAgainSection lists={lists} />
          <DockCardRoom />
        </>
      )}
    </>
  );
}

/**
 * A list: its name and what's on it open it, the ring says how much is left, and the ⋯ beside it
 * renames or deletes it. Someone out shopping for it is said in the area's colour.
 */
function ListRow({ list, index }: { list: ShoppingListSummary; index: number }) {
  const { user } = householdRoute.useRouteContext();
  const preview = useListPreview(list.id, { follow: index < LOAD_AHEAD, viewerId: user.id });
  return (
    <li className="relative flex items-center gap-1 pr-2">
      {index > 0 && <span aria-hidden className="absolute inset-x-0 top-0 ml-5 h-px bg-border" />}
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

/** The last row: names a new list in a sheet, and opens it */
function NewListRow() {
  const navigate = useNavigate();
  const { create } = useManageLists();
  const [naming, setNaming] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const open = (listId: string) => {
    setNaming(false);
    void navigate({ to: "/lists/$listId", params: { listId } });
  };

  return (
    <li className="relative">
      <span aria-hidden className="absolute inset-x-0 top-0 ml-5 h-px bg-border" />
      <button
        type="button"
        onClick={() => setNaming(true)}
        className="flex min-h-13 w-full items-center gap-2 px-5 text-left text-[0.9375rem] font-semibold text-area-fg outline-none transition-colors duration-150 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/70 lg:rounded-2xl"
      >
        <PlusIcon aria-hidden weight="bold" className="size-4" />
        New list
      </button>
      <Drawer open={naming} onOpenChange={setNaming}>
        <SheetContent
          initialFocus={(openedBy) =>
            formFocusTarget(formRef.current, { forTyping: true, openedBy })
          }
        >
          <SheetHeader>
            <DrawerTitle>New list</DrawerTitle>
            <DrawerDescription>Everyone in your household sees it.</DrawerDescription>
          </SheetHeader>
          {/* Mounted only while open, so it starts empty each time */}
          {naming && (
            <ListNameForm
              formRef={formRef}
              saveLabel="Make list"
              onSave={(name) => open(create(name))}
              onOpen={open}
            />
          )}
        </SheetContent>
      </Drawer>
    </li>
  );
}

/**
 * "Buy again" on the overview: the household's regulars as chips, put back with one tap on the list
 * the dock's field adds to.
 */
function BuyAgainSection({ lists }: { lists: ShoppingListSummary[] }) {
  const { target } = useAddTarget(lists);
  const historyCount = useBuyAgainHistoryCount();

  if (!target || historyCount === 0) return null;
  return <BuyAgainForList target={target} />;
}

/** Buy again chips for the list the dock adds to */
function BuyAgainForList({ target }: { target: ShoppingListSummary }) {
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
        <p className="min-w-0 truncate text-[0.8125rem] text-muted-foreground">
          Adds to <b className="font-[750] text-foreground">{target.name}</b>
        </p>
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
