import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type FormEvent,
  type ReactNode,
} from "react";

import { ArrowRightIcon, ClockCounterClockwiseIcon, PlusIcon } from "@/components/icons.ts";
import { Fold } from "@/components/layout/Fold.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import type { PersonSummary } from "@/lib/shared-with.ts";
import { visibleTop } from "@/lib/use-settling-items.ts";
import { cn } from "cn";

import { useBuyAgainChips } from "../buy-again-chips.hooks.ts";
import { afterPaint, useTimedValue } from "../buy-again-sheet.hooks.ts";
import { listOffer, MAX_LIST_NAME, readTyped, type Typed } from "../dock-typing.ts";
import { keepFocus } from "../keep-focus.ts";
import { pastedItems } from "../several-items.ts";
import { useListEntry } from "../list-entry.hooks.ts";
import type { Outcome } from "../list-entry.ts";
import { addHint } from "../plain-lists.ts";
import { isWithin, rowOf, showRow } from "../show-row.ts";
import type { ShoppingListSummary } from "../shopping.api.ts";
import {
  useAddTarget,
  useBuyAgainBeside,
  useBuyAgainFor,
  useBuyAgainHistoryCount,
  useListAisles,
  useManageLists,
  useNowSinceForeground,
  useSendLines,
} from "../shopping.hooks.ts";
import { listQuery, listsQuery } from "../shopping.queries.ts";
import { BuyAgainChips } from "./BuyAgainChips.tsx";
import { BuyAgainSheet } from "./BuyAgainSheet.tsx";
import { AddedCard } from "./AddedCard.tsx";
import { ClashCard } from "./ClashCard.tsx";
import { TypedCard } from "./TypedCard.tsx";
import { ListPicker } from "./ListPicker.tsx";

/** How long the dock says where something went */
const ADDED_FOR = 4_000;
/** Room for a pasted shopping note; each item is kept to the API's limit (splitEntries) */
const MAX_TYPED = 1_000;

/**
 * Shopping's part of the dock: a field that adds to the open list, or on the overview to the list
 * picked in it. With no lists yet, a field that makes the first one and opens it.
 */
export function ShopDock({ viewer }: { viewer: PersonSummary }) {
  const listId = useParams({ strict: false }).listId;
  return listId ? (
    <OpenListField key={listId} listId={listId} viewer={viewer} />
  ) : (
    <OverviewField viewer={viewer} />
  );
}

/** The field's shell: the + that sends it and the input */
function DockForm({
  onSubmit,
  canSubmit,
  submitLabel,
  children,
}: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  canSubmit: boolean;
  submitLabel: string;
  children: ReactNode;
}) {
  return (
    <form
      onSubmit={onSubmit}
      className="flex h-[52px] w-full items-center gap-2 rounded-[22px] bg-dock-field pr-1 pl-1.5 focus-within:ring-2 focus-within:ring-area/40 lg:bg-muted"
    >
      <button
        type="submit"
        aria-label={submitLabel}
        disabled={!canSubmit}
        // Keeps the keyboard up for the next one
        onMouseDown={(event) => event.preventDefault()}
        className="relative grid size-10 shrink-0 place-items-center rounded-[14px] bg-primary text-primary-foreground outline-none transition-[scale,opacity] duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.92] disabled:opacity-100 after:absolute after:-inset-0.5 motion-reduce:active:scale-100"
      >
        <PlusIcon weight="bold" className="size-[22px]" />
      </button>
      {children}
    </form>
  );
}

const FIELD =
  "h-full min-w-0 flex-1 bg-transparent pr-1 text-ellipsis text-[1.0625rem] outline-none placeholder:text-muted-foreground";

/** On the overview while there are no lists: type a name, and the list is made and opened */
function NewListField() {
  const navigate = useNavigate();
  const { create } = useManageLists();
  const [name, setName] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const listId = create(trimmed);
    setName("");
    void navigate({ to: "/lists/$listId", params: { listId } });
  }

  return (
    <DockForm onSubmit={submit} canSubmit={name.trim() !== ""} submitLabel="Make list">
      <input
        aria-label="New list"
        placeholder="New list"
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={MAX_LIST_NAME}
        autoComplete="off"
        enterKeyHint="go"
        className={FIELD}
      />
    </DockForm>
  );
}

/** On the overview: adds to the list picked in the field, and can open or make a list by name */
function OverviewField({ viewer }: { viewer: PersonSummary }) {
  const navigate = useNavigate();
  const { data: lists = [] } = useQuery(listsQuery());
  const { target, pick } = useAddTarget(lists);
  const { create } = useManageLists();
  const added = useTimedValue<Added>(ADDED_FOR);
  if (!target) return <NewListField />;

  const open = (listId: string) => void navigate({ to: "/lists/$listId", params: { listId } });
  return (
    <ItemField
      listId={target.id}
      listName={target.name}
      viewer={viewer}
      placeholder={lists.length > 1 ? "Add an item to" : `Add to ${target.name}`}
      goesTo={() => target.name}
      onAdded={(item) => added.show({ ...item, to: target.name })}
      onType={added.clear}
      added={
        added.value && (
          <AddedCard
            name={added.value.name}
            to={added.value.to}
            show={
              <Link to="/lists/$listId" params={{ listId: target.id }} className={SHOW}>
                Show
              </Link>
            }
          />
        )
      }
      lists={{
        all: lists,
        onPick: (listId) => {
          added.clear();
          pick(listId);
        },
        onOpen: open,
        onMake: (name) => open(create(name)),
      }}
    />
  );
}

const SHOW = cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-11 shrink-0 text-area-fg");

/** What the field just added, and where it went */
type Added = { itemId: string; name: string; to: string | null };

/** On the overview: the household's lists, and what the field does with them */
type OverviewLists = {
  all: readonly ShoppingListSummary[];
  /** Adds to this one from now on */
  onPick: (listId: string) => void;
  onOpen: (listId: string) => void;
  onMake: (name: string) => void;
};

/** What's typed may be a list's name: open that list, or make it */
function ListAction({
  typed,
  lists: { all, onOpen, onMake },
}: {
  typed: Typed;
  lists: OverviewLists;
}) {
  const offer = listOffer(typed, all);
  if (!offer) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      onMouseDown={keepFocus}
      onClick={() => (offer.kind === "open" ? onOpen(offer.list.id) : onMake(offer.name))}
      className="-mx-2 -mb-1.5 flex h-11 w-[calc(100%+1rem)] justify-start gap-1.5 px-2 text-area-fg"
    >
      {offer.kind === "open" ? (
        <ArrowRightIcon aria-hidden weight="bold" className="size-4" />
      ) : (
        <PlusIcon aria-hidden weight="bold" className="size-4" />
      )}
      <span className="truncate">
        {offer.kind === "open"
          ? `Open the list ${offer.list.name}`
          : `Make a list called ${offer.name}`}
      </span>
    </Button>
  );
}

/** On a list: adds to it, saying where an item went when its row is out of sight */
function OpenListField({ listId, viewer }: { listId: string; viewer: PersonSummary }) {
  const { data: list } = useQuery(listQuery(listId));
  const aisles = useListAisles(list);
  const [restockOpen, setRestockOpen] = useState(false);
  const historyCount = useBuyAgainHistoryCount();
  // The panel beside the list has the regulars then, so the dock offers only what matches typing
  const beside = useBuyAgainBeside();
  // Counted afresh when the app comes back to the foreground, unlike the chips
  const foregroundNow = useNowSinceForeground();
  const runningLowCount = useBuyAgainFor(listId, foregroundNow).runningLowToAdd().length;
  const added = useTimedValue<Added>(ADDED_FOR);
  if (!list) return null;

  const aisleOf = (name: string) => (aisles.sorted ? aisles.of(name) : null);
  const onAdded = (item: { itemId: string; name: string }, dockTop: () => number) =>
    afterPaint(() => {
      const row = rowOf(item.itemId);
      const edges = { top: visibleTop(), bottom: dockTop() };
      if (row && isWithin(row.getBoundingClientRect(), edges)) return;
      added.show({ ...item, to: aisleOf(item.name) });
    });

  return (
    <>
      <ItemField
        listId={listId}
        listName={list.name}
        viewer={viewer}
        placeholder={addHint(list.name, list.items.length, aisles.sorted)}
        goesTo={aisleOf}
        chipsOnFocus={!beside}
        onAdded={onAdded}
        onType={added.clear}
        added={
          added.value && (
            <AddedCard
              name={added.value.name}
              to={added.value.to}
              show={
                <button
                  type="button"
                  className={SHOW}
                  onClick={() => {
                    const row = added.value && rowOf(added.value.itemId);
                    if (row) showRow(row);
                    // This button goes, and focus left on it would be lost
                    row
                      ?.querySelector<HTMLElement>("[role='checkbox']")
                      ?.focus({ preventScroll: true });
                    added.clear();
                  }}
                >
                  Show
                </button>
              }
            />
          )
        }
        buyAgain={
          historyCount > 0 && !beside
            ? { runningLowCount, onOpen: () => setRestockOpen(true) }
            : undefined
        }
      />

      {/* Rendered outside the dock focus wrapper so portal focus never expands dock chips */}
      <BuyAgainSheet
        open={restockOpen && !beside}
        onOpenChange={setRestockOpen}
        listId={listId}
        listName={list.name}
        viewer={viewer}
      />
    </>
  );
}

/**
 * Adds what's typed to a list: one item, or several with commas or a pasted note. While typing, a
 * card shows what's on the list already and how it'll be read, and the chips narrow to match.
 * Something the list has already isn't added twice: a card offers to change its amount, untick it,
 * or add a new row anyway.
 */
function ItemField({
  listId,
  listName,
  viewer,
  placeholder,
  goesTo,
  chipsOnFocus = false,
  added,
  onAdded,
  onType,
  lists,
  buyAgain,
}: {
  listId: string;
  listName: string;
  viewer: PersonSummary;
  placeholder: string;
  /** Where the card says a typed item goes: its aisle, or the list */
  goesTo: (name: string) => string | null;
  /** Buy again's chips show once the field has focus, not only while typing */
  chipsOnFocus?: boolean;
  /** The card for what was just added, while it's up */
  added: ReactNode;
  onAdded: (item: { itemId: string; name: string }, dockTop: () => number) => void;
  onType: () => void;
  lists?: OverviewLists;
  buyAgain?: { runningLowCount: number; onOpen: () => void };
}) {
  const dockRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const listEntry = useListEntry(listId, viewer);
  const sendLines = useSendLines(viewer);
  const { data: list } = useQuery(listQuery(listId));
  const typed = readTyped(text, list?.items ?? []);
  const isTyping = typed.lines.some((line) => /[\p{L}\p{N}]/u.test(line));
  // Several items match no past buy between them
  const chipRow = useBuyAgainChips(listId, viewer, { typed: text, onClash: "ask" });

  // The clash card is the visit's (see list-entry.ts), which the overview's chips can keep after
  // the list closes: it never outlives the field, so it isn't up again on coming back
  const dismissClash = useEffectEvent(() => listEntry.dismissClash());
  useEffect(() => () => dismissClash(), []);

  /** Something the list has already isn't added twice: listEntry opens the clash card */
  function done(outcome: Outcome | null, { focus }: { focus: boolean }) {
    setText("");
    if (outcome?.kind === "added") {
      const { itemId, name } = outcome;
      onAdded({ itemId, name }, () => dockRef.current?.getBoundingClientRect().top ?? 0);
    }
    if (focus) inputRef.current?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (typed.several.length > 0) {
      sendLines({ listId, listName, lines: typed.lines });
      done(null, { focus: true });
    } else if (typed.entry?.name) {
      done(listEntry.put(typed.entry, { onClash: "ask" }), { focus: true });
    }
  }

  /** A pasted note's lines would run together in a one-line field */
  function paste(event: ClipboardEvent<HTMLInputElement>) {
    const lines = pastedItems(event.clipboardData.getData("text"));
    if (lines === null) return;
    event.preventDefault();
    const { value, selectionStart, selectionEnd } = event.currentTarget;
    const before = value.slice(0, selectionStart ?? value.length);
    type((before + lines + value.slice(selectionEnd ?? value.length)).slice(0, MAX_TYPED));
  }

  function type(value: string) {
    setText(value);
    onType();
    listEntry.dismissClash();
  }

  function tapChip(name: string) {
    // Idle chips shouldn't pop up the keyboard when the input wasn't focused; BuyAgainChips's
    // preventDefault on mousedown already keeps it up when it was
    done(chipRow.tap(name), { focus: isTyping });
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
  }

  function openBuyAgain() {
    setFocused(false);
    inputRef.current?.blur();
    buyAgain?.onOpen();
  }

  // The dock stays slim while ticking items in the aisle
  const chipsOpen = (isTyping || (focused && chipsOnFocus)) && chipRow.chips.length > 0;
  const clash = listEntry.clash();
  return (
    <div
      ref={dockRef}
      onFocus={(event) => {
        if (event.currentTarget.contains(event.target)) setFocused(true);
      }}
      onBlur={handleBlur}
      className="flex flex-col"
    >
      {clash ? (
        <ClashCard
          clash={clash}
          viewerId={viewer.id}
          onSettle={(choice) => listEntry.settle(clash, choice)}
        />
      ) : isTyping ? (
        <TypedCard
          typed={typed}
          goesTo={typed.entry && goesTo(typed.entry.name)}
          action={lists && <ListAction typed={typed} lists={lists} />}
        />
      ) : (
        added
      )}

      {/* Takes back the chip row's py-1 from the spacing, keeping its rings inside the Fold, which clips */}
      <Fold open={chipsOpen} speed="fast" className={cn(chipsOpen && "-mt-1 mb-0.5")}>
        <BuyAgainChips
          chips={chipRow.chips}
          label={chipRow.label}
          onTap={tapChip}
          toggles={chipRow.toggles}
          className="px-1"
        />
      </Fold>

      <DockForm onSubmit={submit} canSubmit={isTyping} submitLabel={`Add to ${listName}`}>
        <input
          ref={inputRef}
          aria-label={`Add to ${listName}`}
          placeholder={placeholder}
          value={text}
          onChange={(event) => type(event.target.value)}
          onPaste={paste}
          maxLength={MAX_TYPED}
          autoComplete="off"
          enterKeyHint="done"
          className={FIELD}
        />
        {lists && (
          <ListPicker
            lists={lists.all}
            value={listId}
            onChange={(picked) => {
              listEntry.dismissClash();
              lists.onPick(picked);
            }}
          />
        )}
        {buyAgain && !isTyping && (
          <BuyAgainButton runningLowCount={buyAgain.runningLowCount} onOpen={openBuyAgain} />
        )}
      </DockForm>
    </div>
  );
}

/** Opens Buy again, with how many things are running low */
function BuyAgainButton({
  runningLowCount,
  onOpen,
}: {
  runningLowCount: number;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={runningLowCount > 0 ? `Buy again, ${runningLowCount} running low` : "Buy again"}
      onMouseDown={keepFocus}
      onClick={onOpen}
      className="relative flex h-10 shrink-0 items-center gap-1 rounded-[14px] px-2.5 text-sm font-[750] text-area-fg outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) after:absolute after:-inset-0.5 hover:bg-area-tint/70 focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.94] motion-reduce:active:scale-100"
    >
      <ClockCounterClockwiseIcon aria-hidden weight="bold" className="size-[19px]" />
      {runningLowCount > 0 && (
        <span className="text-xs leading-none tabular-nums">{runningLowCount}</span>
      )}
    </button>
  );
}
