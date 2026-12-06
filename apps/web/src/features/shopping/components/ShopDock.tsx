import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useRef, useState, type FocusEvent, type FormEvent, type ReactNode } from "react";

import { ClockCounterClockwiseIcon, InfoIcon, PlusIcon } from "@/components/icons.ts";
import { Fold } from "@/components/layout/Fold.tsx";
import { Button } from "@/components/ui/button";
import { firstName, type PersonSummary } from "@/lib/shared-with.ts";
import { cn } from "cn";

import { categorize, categoryName } from "../categories.ts";
import { parseEntry, type Entry } from "../item-entry.ts";
import { nextAmount, type Clash, type ClashChoice, type Outcome } from "../list-entry.ts";
import { useBuyAgainChips } from "../buy-again-chips.hooks.ts";
import { useListEntry } from "../list-entry.hooks.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import {
  useBuyAgainFor,
  useBuyAgainHistoryCount,
  useManageLists,
  useNowSinceForeground,
} from "../shopping.hooks.ts";
import { listQuery } from "../shopping.queries.ts";
import { BuyAgainChips } from "./BuyAgainChips.tsx";
import { BuyAgainSheet } from "./BuyAgainSheet.tsx";
import { m } from "@/paraglide/messages.js";
import { messageParts } from "@/lib/message-parts.tsx";

/**
 * Shopping's part of the dock. On a list: Buy again chips over a field that adds straight to it,
 * catching what's already there. On the overview: a field that starts a new list and opens it.
 */
export function ShopDock({ viewer }: { viewer: PersonSummary }) {
  const listId = useParams({ strict: false }).listId;
  return listId ? <ItemField key={listId} listId={listId} viewer={viewer} /> : <NewListField />;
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
        className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-primary text-primary-foreground outline-none transition-[scale,opacity] duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.92] disabled:opacity-100 motion-reduce:active:scale-100"
      >
        <PlusIcon weight="bold" className="size-[22px]" />
      </button>
      {children}
    </form>
  );
}

const FIELD =
  "h-full min-w-0 flex-1 bg-transparent pr-3 text-[1.0625rem] outline-none placeholder:text-muted-foreground";

/** On the overview: type a name, and the list is made and opened */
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
    <DockForm onSubmit={submit} canSubmit={name.trim() !== ""} submitLabel={m.shopping_make_list()}>
      <input
        aria-label={m.shopping_new_list()}
        placeholder={m.shopping_new_list()}
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={60}
        autoComplete="off"
        enterKeyHint="go"
        className={FIELD}
      />
    </DockForm>
  );
}

/**
 * On a list: adds what's typed to it. While typing, a card says how it'll be read ("Adds Oat milk
 * · 2 to Dairy & Eggs") and the chips narrow to match. Something the list has already isn't added
 * twice: a card offers to change its amount, untick it, or add a new row anyway.
 */
function ItemField({ listId, viewer }: { listId: string; viewer: PersonSummary }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [focused, setFocused] = useState(false);
  const [restockOpen, setRestockOpen] = useState(false);
  const [clash, setClash] = useState<Clash | null>(null);
  const { data: list } = useQuery(listQuery(listId));
  const listEntry = useListEntry(listId, viewer);
  const historyCount = useBuyAgainHistoryCount();
  // Counted afresh when the app comes back to the foreground, unlike the chips
  const foregroundNow = useNowSinceForeground();
  const runningLowCount = useBuyAgainFor(listId, foregroundNow).runningLowToAdd().length;
  const entry = typed.trim() ? parseEntry(typed) : null;
  const isTyping = Boolean(entry?.name);
  const chipRow = useBuyAgainChips(listId, viewer, { typed, onClash: "ask" });
  // Keep the dock slim while ticking items in the aisle; reveal quick chips once focused or typing
  const showChips = isTyping || focused;

  /** Something the list has already isn't added twice: the clash card asks what to do */
  function showOutcome(outcome: Outcome, { focus }: { focus: boolean }) {
    setClash(outcome.kind === "clash" ? outcome : null);
    setTyped("");
    if (focus) inputRef.current?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (entry?.name) showOutcome(listEntry.put(entry, { onClash: "ask" }), { focus: true });
  }

  function tapChip(name: string) {
    // Idle chips shouldn't pop up the keyboard when the input wasn't focused; BuyAgainChips's
    // preventDefault on mousedown already keeps it up when it was
    showOutcome(chipRow.tap(name), { focus: isTyping });
  }

  function openRestock() {
    setFocused(false);
    inputRef.current?.blur();
    setRestockOpen(true);
  }

  function handleFocus(event: FocusEvent<HTMLDivElement>) {
    if (event.currentTarget.contains(event.target)) {
      setFocused(true);
    }
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setFocused(false);
    }
  }

  if (!list) return null;
  const chipsOpen = showChips && chipRow.chips.length > 0;
  const showBuyAgain = !isTyping && historyCount > 0;

  return (
    <>
      <div onFocus={handleFocus} onBlur={handleBlur} className="flex flex-col">
        <TypedCard
          clash={clash}
          items={list.items}
          entry={entry}
          viewerId={viewer.id}
          onSettle={(settled, choice) => {
            listEntry.settle(settled, choice);
            setClash(null);
          }}
        />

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

        <DockForm
          onSubmit={submit}
          canSubmit={Boolean(entry?.name)}
          submitLabel={m.shopping_add_to({ list: list.name })}
        >
          <input
            ref={inputRef}
            aria-label={m.shopping_add_to({ list: list.name })}
            placeholder={m.shopping_add_to_placeholder({ list: list.name })}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setClash(null);
            }}
            maxLength={100}
            autoComplete="off"
            enterKeyHint="done"
            className={cn(FIELD, showBuyAgain && "pr-1")}
          />
          {showBuyAgain && (
            <BuyAgainButton runningLowCount={runningLowCount} onOpen={openRestock} />
          )}
        </DockForm>
      </div>

      {/* Rendered outside the dock focus wrapper so portal focus never expands dock chips */}
      <BuyAgainSheet
        open={restockOpen}
        onOpenChange={setRestockOpen}
        listId={listId}
        listName={list.name}
        viewer={viewer}
      />
    </>
  );
}

/** Above the field: the clash card while it's up, else how what's typed will be read */
function TypedCard({
  clash,
  items,
  entry,
  viewerId,
  onSettle,
}: {
  clash: Clash | null;
  items: readonly ShoppingItem[];
  entry: Entry | null;
  viewerId: string;
  onSettle: (clash: Clash, choice: ClashChoice) => void;
}) {
  // The clash card follows housemates' changes while it's up
  const clashing = clash && items.find((item) => item.id === clash.item.id);
  if (clash && clashing) {
    return (
      <div className="mb-1.5">
        <ClashCard
          item={clashing}
          nextAmount={nextAmount(clashing, clash.entry)}
          viewerId={viewerId}
          onSettle={(choice) => onSettle(clash, choice)}
        />
      </div>
    );
  }
  if (!entry?.name) return null;
  return (
    <div className="mb-1.5">
      <Preview entry={entry} />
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
      aria-label={
        runningLowCount > 0
          ? m.shopping_buy_again_running_low({ count: runningLowCount })
          : m.buy_again_title()
      }
      onMouseDown={keepFocus}
      onClick={onOpen}
      className="flex h-10 shrink-0 items-center gap-1 rounded-[14px] px-2.5 text-sm font-[750] text-area-fg outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) hover:bg-area-tint/70 focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.94] motion-reduce:active:scale-100"
    >
      <ClockCounterClockwiseIcon aria-hidden weight="bold" className="size-[19px]" />
      {runningLowCount > 0 && (
        <span className="text-xs leading-none tabular-nums">{runningLowCount}</span>
      )}
    </button>
  );
}

/** For buttons beside the field: they don't take its focus, so the keyboard stays up */
function keepFocus(event: { preventDefault: () => void }) {
  event.preventDefault();
}

const CARD =
  "mx-1 rounded-[18px] bg-card px-3.5 py-2.5 text-sm shadow-[0_1px_0_var(--dock-line)] transition-[opacity,translate] duration-200 ease-(--ease-out) starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none";

/** How what's typed will be read: "Adds Oat milk · 2 to Dairy & Eggs" */
function Preview({ entry }: { entry: Entry }) {
  return (
    <p
      aria-live="polite"
      className={cn(CARD, "flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground")}
    >
      {entry.quantity
        ? messageParts(m.shopping_preview_amount, {
            name: <Tag>{entry.name}</Tag>,
            quantity: <Tag>{entry.quantity}</Tag>,
            category: <Tag>{categoryName(categorize(entry.name))}</Tag>,
          })
        : messageParts(m.shopping_preview, {
            name: <Tag>{entry.name}</Tag>,
            category: <Tag>{categoryName(categorize(entry.name))}</Tag>,
          })}
    </p>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return <b className="rounded-md bg-muted px-1.5 py-0.5 font-[650] text-foreground">{children}</b>;
}

/**
 * The list has it already. Waiting: change its amount, or add it anyway. Ticked: put it back on
 * the list, or add a new row.
 */
function ClashCard({
  item,
  nextAmount: nextQuantity,
  viewerId,
  onSettle,
}: {
  /** The item as it is now, following housemates' changes while the card is up */
  item: ShoppingItem;
  /** What "Make it …" offers (see list-entry.ts), or null for nothing */
  nextAmount: string | null;
  viewerId: string;
  onSettle: (choice: ClashChoice) => void;
}) {
  const ticker = item.checkedBy
    ? item.checkedBy.id === viewerId
      ? m.person_you()
      : firstName(item.checkedBy.name)
    : m.shopping_someone();

  return (
    <output className={cn(CARD, "block")}>
      <p className="flex items-start gap-2">
        <InfoIcon aria-hidden weight="bold" className="mt-0.5 size-4 shrink-0 text-area-fg" />
        <span className="min-w-0">
          <b className="font-[700]">{m.shopping_clash_title({ name: item.name })}</b>
          <span className="block text-[0.8125rem] text-muted-foreground">
            {item.checked
              ? m.shopping_clash_ticked({ name: ticker })
              : item.quantity
                ? m.shopping_clash_waiting_amount({ quantity: item.quantity })
                : m.shopping_clash_waiting()}
          </span>
        </span>
      </p>
      <div className="mt-2 flex gap-2">
        {item.checked ? (
          <Button
            size="sm"
            onMouseDown={keepFocus}
            onClick={() => onSettle("untick")}
            className="h-9 flex-1"
          >
            {m.shopping_untick({ name: item.name })}
          </Button>
        ) : (
          nextQuantity && (
            <Button
              size="sm"
              onMouseDown={keepFocus}
              onClick={() => onSettle("set-amount")}
              className="h-9 flex-1"
            >
              {m.shopping_make_it({ quantity: nextQuantity })}
            </Button>
          )
        )}
        <Button
          size="sm"
          variant="secondary"
          onMouseDown={keepFocus}
          onClick={() => onSettle("add-another")}
          className="h-9 flex-1"
        >
          {m.shopping_add_new_row()}
        </Button>
      </div>
    </output>
  );
}
