import type { QueryClient } from "@tanstack/react-query";

import type { PersonSummary } from "../../lib/shared-with.ts";

import { buyAgainChips, type BuyAgainChip, type BuyAgainChipRow } from "./buy-again-chips.ts";
import { readTyped, type Typed } from "./dock-typing.ts";
import { findOnList, foldName, parseEntry } from "./item-entry.ts";
import {
  listEntry,
  whoTicked,
  type Clash,
  type ClashChoice,
  type ListEntry,
  type Outcome,
} from "./list-entry.ts";
import { neededItems, type NeededItem } from "./send-lines.ts";
import { fitAmount } from "./item-amounts.ts";
import { manageListCommands } from "./shopping-commands.ts";
import type { ShoppingItem } from "./shopping.api.ts";
import { historyQuery, listQuery } from "./shopping.queries.ts";

export const FIRST_LIST = "Groceries";

const COMMON_ITEMS = ["Milk", "Bread", "Eggs", "Bananas", "Coffee"];
const MAX_CHIPS = 12;
const SECOND_TAP_MS = 500;

type AddStep = { text: string; typed: string; undo: () => boolean };

export type AddingState = {
  steps: readonly AddStep[];
  note: string | null;
  said: string;
  asked: string;
  at: number;
};

export const NOTHING_ADDED: AddingState = { steps: [], note: null, said: "", asked: "", at: 0 };

export type AddingLine = {
  kind: "asks" | "on-list" | "reads" | "added" | "note";
  text: string;
};

export type Adding = { state: AddingState; text: string };

export type Submitted = Adding & { next: "stay" | "close" | "say-what" };

export type ItemAdding = {
  chips: BuyAgainChip[];
  chipsLabel: string;
  chipsToggle: boolean;
  line: (state: AddingState) => AddingLine | null;
  button: (state: AddingState) => string;
  submit: (state: AddingState, now: number) => Submitted;
  addAnyway: (state: AddingState, now: number) => AddingState;
  tap: (state: AddingState, name: string, now: number) => Adding;
  undo: (state: AddingState) => Adding;
  typing: (state: AddingState) => AddingState;
  leave: () => void;
};

type AddingTo = {
  listId: string | null;
  viewer: PersonSummary;
  now: Temporal.Instant;
  text: string;
};

export function itemAdding(queryClient: QueryClient, to: AddingTo): ItemAdding {
  const { listId, viewer, text } = to;
  const open = listId === null ? null : listEntry(queryClient, listId, viewer);
  const items = itemsOn(queryClient, listId);
  const clash = open?.clash() ?? null;
  const answer = clash && answerTo(clash);

  let made: string | null = null;
  function entry(): ListEntry {
    if (open) return open;
    made ??= manageListCommands(queryClient).create(FIRST_LIST);
    return listEntry(queryClient, made, viewer);
  }

  function takingBack(takeBack: () => boolean): () => boolean {
    const firstList = made;
    return () => {
      const undone = takeBack();
      if (undone && firstList !== null && itemsOn(queryClient, firstList).length === 0) {
        const list = { id: firstList, name: FIRST_LIST };
        manageListCommands(queryClient).remove(list, { leftItsPage: false });
      }
      return undone;
    };
  }

  const suggestions = suggested(queryClient, to, entry);

  function after(state: AddingState, at: number, outcome: Outcome, typed: string): AddingState {
    if (outcome.kind === "clash") {
      return { ...state, note: null, said: "", asked: typed, at };
    }
    if (outcome.kind === "already-there") {
      return noted(state, at, `Already on the list: ${withAmount(outcome.item)}`);
    }
    const now = itemsOn(queryClient, listId ?? made);
    const undo = takingBack(() => entry().undo([outcome]) > 0);
    return stepped(state, at, { text: wordsFor(outcome, now), typed, undo });
  }

  function addSeveral(state: AddingState, at: number, lines: string[]): AddingState {
    const { things, there, putting } = sorted(lines, items);
    const left = leftAsIs(things, there.length);
    if (putting.length === 0) {
      return noted(state, at, [allThere(there.length), ...left.short].join(", "));
    }
    const added = entry().putAll(putting);
    const names = putting.map(withAmount);
    const what = names.length === 1 ? names.join("") : `${names.length} items`;
    const rest = [...left.short, ...left.there];
    return stepped(
      state,
      at,
      {
        text: [`${what} added`, ...rest].join(", "),
        typed: text,
        undo: takingBack(() => added.undo() > 0),
      },
      `${[`${names.join(", ")} added`, ...rest].join(", ")}.`,
    );
  }

  function settle(state: AddingState, at: number, choice: ClashChoice): AddingState {
    if (!clash) return state;
    return after(state, at, entry().settle(clash, choice), state.asked);
  }

  return {
    chips: suggestions.chips,
    chipsLabel: suggestions.label,
    chipsToggle: suggestions.toggles,

    line: (state) => {
      if (clash) return { kind: "asks", text: askText(clash, viewer.id) };
      const happened = lastThing(state);
      const justHappened = happened !== null && state.said !== "";
      return justHappened ? happened : (readsAs(readTyped(text, items), items) ?? happened);
    },

    button: (state) => {
      if (answer) return answer.label;
      return isDone(state, text) ? "Done" : "Add item";
    },

    submit: (state, at) => {
      const tooSoon = at - state.at < SECOND_TAP_MS;
      const stay = (next: AddingState, left = text): Submitted => ({
        state: next,
        text: left,
        next: "stay",
      });
      if (answer) {
        if (tooSoon) return stay(state);
        if (answer.choice) return stay(settle(state, at, answer.choice));
        entry().dismissClash();
        return { state: { ...state, asked: "" }, text, next: "close" };
      }
      if (isDone(state, text)) return tooSoon ? stay(state) : { state, text, next: "close" };
      const typed = readTyped(text, items);
      if (typed.several.length > 0) return stay(addSeveral(state, at, typed.lines), "");
      if (!typed.entry?.name) return { state, text, next: "say-what" };
      return stay(after(state, at, entry().put(typed.entry, { onClash: "ask" }), text), "");
    },

    addAnyway: (state, at) =>
      at - state.at < SECOND_TAP_MS ? state : settle(state, at, "add-another"),

    tap: (state, name, at) => {
      const before = findOnList(items, name);
      const outcome = suggestions.tap(name);
      if (outcome.kind !== "taken-off" && outcome.kind !== "ticked-again") {
        return { state: after(state, at, outcome, text), text: "" };
      }
      const words = outcome.kind === "taken-off" ? `${name} taken off` : `${name} ticked again`;
      const quantity = before?.quantity ?? null;
      const undo = () => {
        entry().put({ name, quantity }, { onClash: "settle" });
        return true;
      };
      return { state: stepped(state, at, { text: words, typed: text, undo }), text: "" };
    },

    undo: (state) => {
      const last = state.steps.at(-1);
      if (!last) return { state, text };
      const before = { ...state, steps: state.steps.slice(0, -1) };
      if (!last.undo()) return { state: noted(before, state.at, "Someone changed it since"), text };
      return {
        state: { ...before, note: null, said: `Undone: ${last.text}.` },
        text: text.trim() ? text : last.typed,
      };
    },

    typing: (state) => {
      if (clash) open?.dismissClash();
      return state.note === null && state.said === "" && state.asked === ""
        ? state
        : { ...state, note: null, said: "", asked: "" };
    },

    leave: () => open?.dismissClash(),
  };
}

function itemsOn(queryClient: QueryClient, listId: string | null): readonly ShoppingItem[] {
  return (listId && queryClient.getQueryData(listQuery(listId).queryKey)?.items) || [];
}

function stepped(
  state: AddingState,
  at: number,
  step: AddStep,
  said: string = `${step.text}.`,
): AddingState {
  return { steps: [...state.steps, step], note: null, said, asked: "", at };
}

function noted(state: AddingState, at: number, note: string): AddingState {
  return { ...state, note, said: `${note}.`, asked: "", at };
}

type Putting = { name: string; quantity: string | null };

function sorted(
  lines: readonly string[],
  items: readonly ShoppingItem[],
): { things: NeededItem[]; there: NeededItem[]; putting: Putting[] } {
  const things = neededItems(lines, items);
  const there = things.filter(({ onList }) => onList && !onList.checked);
  const putting = things
    .filter((thing) => !there.includes(thing))
    .map(({ name, needed, onList }) => ({
      name: onList?.name ?? name,
      quantity: onList ? onList.quantity : needed && fitAmount(needed),
    }));
  return { things, there, putting };
}

function allThere(count: number): string {
  return `${count === 2 ? "Both" : `All ${count}`} on the list already`;
}

function readsAs(
  { lines, entry, several, onList, moreOnList }: Typed,
  items: readonly ShoppingItem[],
): AddingLine | null {
  const [first] = onList;
  if (first) {
    const more = onList.length - 1 + moreOnList;
    const rest = more > 0 ? ` and ${more} more` : "";
    return { kind: "on-list", text: `On the list: ${withAmount(first)}${rest}` };
  }
  if (several.length > 0) {
    const { there, putting } = sorted(lines, items);
    if (putting.length === 0) return { kind: "reads", text: allThere(there.length) };
    const count = putting.length === 1 ? "" : `${putting.length}: `;
    return { kind: "reads", text: `Adds ${count}${putting.map(withAmount).join(", ")}` };
  }
  return entry?.name && entry.quantity
    ? { kind: "reads", text: `Adds ${withAmount(entry)}` }
    : null;
}

function lastThing({ note, steps }: AddingState): AddingLine | null {
  if (note !== null) return { kind: "note", text: note };
  const last = steps.at(-1);
  return last ? { kind: "added", text: last.text } : null;
}

function isDone(state: AddingState, text: string): boolean {
  return text.trim() === "" && (state.steps.length > 0 || state.note !== null);
}

function answerTo({ item, nextAmount }: Clash): { label: string; choice: ClashChoice | null } {
  if (item.checked) return { label: "Untick it", choice: "untick" };
  if (nextAmount) return { label: `Make it ${nextAmount}`, choice: "set-amount" };
  return { label: "Done", choice: null };
}

function askText({ item }: Clash, viewerId: string): string {
  return item.checked
    ? `${whoTicked(item, viewerId)} ticked ${withAmount(item)}`
    : `Already on the list: ${withAmount(item)}`;
}

function wordsFor(
  outcome: Exclude<Outcome, { kind: "clash" | "already-there" }>,
  items: readonly ShoppingItem[],
): string {
  switch (outcome.kind) {
    case "added":
      return `${withAmount(items.find(({ id }) => id === outcome.itemId) ?? { ...outcome, quantity: null })} added`;
    case "unticked":
      return `${outcome.item.name} unticked`;
    case "amount-set":
      return `${outcome.item.name} · ${outcome.amount}`;
    case "taken-off":
      return `${outcome.name} taken off`;
    case "ticked-again":
      return `${outcome.item.name} ticked again`;
  }
}

function leftAsIs(
  things: readonly NeededItem[],
  there: number,
): { short: string[]; there: string[] } {
  const short = things.flatMap(({ onList, mismatch }) =>
    onList && mismatch ? [{ onList, text: `${onList.name} still ${onList.quantity ?? 1}` }] : [],
  );
  const asTheyAre = there - short.filter(({ onList }) => !onList.checked).length;
  const [only] = things.flatMap(({ onList }) => (onList && !onList.checked ? [onList.name] : []));
  const name = there === 1 && only ? only : String(asTheyAre);
  return {
    short: short.map(({ text }) => text),
    there: asTheyAre > 0 ? [`${name} already there`] : [],
  };
}

function withAmount({ name, quantity }: { name: string; quantity: string | null }): string {
  return quantity ? `${name} · ${quantity}` : name;
}

function suggested(
  queryClient: QueryClient,
  { listId, viewer, now, text }: AddingTo,
  entry: () => ListEntry,
): Pick<BuyAgainChipRow, "chips" | "label" | "toggles" | "tap"> {
  const history = queryClient.getQueryData(historyQuery().queryKey) ?? [];
  if (listId !== null && history.length > 0) {
    const options = { now, typed: text, limit: MAX_CHIPS, onClash: "ask" as const };
    return buyAgainChips(queryClient, listId, viewer, options);
  }
  const open = listId === null ? null : entry();
  const items = itemsOn(queryClient, listId);
  const typed = text.trim() ? parseEntry(text) : null;
  const wanted = foldName(typed?.name ?? "");
  const chips = COMMON_ITEMS.filter((name) => foldName(name).startsWith(wanted))
    .map((name) => ({
      name,
      quantity: typed?.quantity ?? null,
      added: !typed && open?.status(name) === "added",
    }))
    .filter(({ name, added }) => added || !findOnList(items, name));
  return {
    chips,
    label: "Common items",
    toggles: !typed,
    tap: (name) =>
      typed
        ? entry().put({ name, quantity: typed.quantity }, { onClash: "ask" })
        : entry().tap(name, null, "ask"),
  };
}
