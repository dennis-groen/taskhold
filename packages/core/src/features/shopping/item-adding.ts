import type { QueryClient } from "@tanstack/react-query";

import { firstName, type PersonSummary } from "../../lib/shared-with.ts";

import { buyAgainChips, type BuyAgainChip } from "./buy-again-chips.ts";
import { readTyped } from "./dock-typing.ts";
import { findOnList } from "./item-entry.ts";
import { listEntry, type Clash, type ClashChoice, type Outcome } from "./list-entry.ts";
import { neededItems, type NeededItem } from "./send-lines.ts";
import { fitAmount } from "./item-amounts.ts";
import { manageListCommands } from "./shopping-commands.ts";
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

export type AddingLine =
  | { kind: "asks"; text: string }
  | { kind: "on-list"; text: string }
  | { kind: "added"; text: string }
  | { kind: "note"; text: string };

export type Submitted = {
  state: AddingState;
  text: string;
  next: "stay" | "close" | "say-what";
};

export type ItemAdding = {
  chips: BuyAgainChip[];
  chipsLabel: string;
  line: (state: AddingState, text: string) => AddingLine | null;
  button: (state: AddingState, text: string) => string;
  submit: (state: AddingState, text: string, now: number) => Submitted;
  addAnyway: (state: AddingState, now: number) => AddingState;
  tap: (state: AddingState, name: string, now: number) => AddingState;
  undo: (state: AddingState, text: string) => { state: AddingState; text: string };
  typing: (state: AddingState) => AddingState;
  leave: () => void;
};

export function itemAdding(
  queryClient: QueryClient,
  { listId, viewer, now }: { listId: string | null; viewer: PersonSummary; now: Temporal.Instant },
): ItemAdding {
  const open = listId === null ? null : listEntry(queryClient, listId, viewer);
  const items = (listId && queryClient.getQueryData(listQuery(listId).queryKey)?.items) || [];
  const clash = open?.clash() ?? null;
  const answer = clash && answerTo(clash);
  const suggestions = suggested(queryClient, { listId, viewer, now });

  const entry = () =>
    open ?? listEntry(queryClient, manageListCommands(queryClient).create(FIRST_LIST), viewer);

  function after(state: AddingState, at: number, outcome: Outcome, typed: string): AddingState {
    if (outcome.kind === "clash") {
      return { ...state, note: null, said: "", asked: typed, at };
    }
    const text = wordsFor(outcome);
    if (text === null) return { ...state, note: alreadyText(outcome), said: "", at };
    return stepped(state, at, { text, typed, undo: () => takeBack(entryFor(), outcome) });
  }

  let used: ReturnType<typeof entry> | null = null;
  function entryFor() {
    used ??= entry();
    return used;
  }

  function addSeveral(state: AddingState, at: number, lines: string[], typed: string): AddingState {
    const things = neededItems(lines, items);
    const there = things.filter(({ onList }) => onList && !onList.checked);
    const fresh = things.filter((thing) => !there.includes(thing));
    const left = leftAsIs(there);
    if (fresh.length === 0) {
      const all = there.length === 2 ? "Both" : `All ${there.length}`;
      const note = `${all} on the list already${left.short ? `, ${left.text}` : ""}`;
      return { ...state, note, said: note, at };
    }
    const added = entryFor().putAll(
      fresh.map(({ name, needed }) => ({ name, quantity: needed && fitAmount(needed) })),
    );
    const [only] = fresh;
    const what = fresh.length === 1 && only ? only.name : `${fresh.length} items`;
    const text = `${what} added${left.text && `, ${left.text}`}`;
    return stepped(
      state,
      at,
      { text, typed, undo: () => added.undo() > 0 },
      `${fresh.map(({ name }) => name).join(", ")} added${left.text && `, ${left.text}`}.`,
    );
  }

  function settle(state: AddingState, at: number, choice: ClashChoice): AddingState {
    if (!clash) return state;
    return after(state, at, entryFor().settle(clash, choice), state.asked);
  }

  return {
    chips: suggestions.chips,
    chipsLabel: suggestions.label,

    line: (state, text) => {
      if (clash) return { kind: "asks", text: askText(clash, viewer.id) };
      const { onList, moreOnList } = readTyped(text, items);
      const [first] = onList;
      if (first) {
        const more = onList.length - 1 + moreOnList;
        const rest = more > 0 ? ` and ${more} more` : "";
        return { kind: "on-list", text: `On the list: ${withAmount(first)}${rest}` };
      }
      if (state.note !== null) return { kind: "note", text: state.note };
      const last = state.steps.at(-1);
      return last ? { kind: "added", text: last.text } : null;
    },

    button: (state, text) => {
      if (answer) return answer.label;
      return isDone(state, text) ? "Done" : "Add item";
    },

    submit: (state, text, at) => {
      const tooSoon = at - state.at < SECOND_TAP_MS;
      const stay = (next: AddingState, left = text): Submitted => ({
        state: next,
        text: left,
        next: "stay",
      });
      if (answer) {
        if (tooSoon) return stay(state);
        if (answer.choice) return stay(settle(state, at, answer.choice));
        entryFor().dismissClash();
        return { state, text, next: "close" };
      }
      if (isDone(state, text)) return tooSoon ? stay(state) : { state, text, next: "close" };
      const typed = readTyped(text, items);
      if (typed.several.length > 0) return stay(addSeveral(state, at, typed.lines, text), "");
      if (!typed.entry?.name) return { state, text, next: "say-what" };
      return stay(after(state, at, entryFor().put(typed.entry, { onClash: "ask" }), text), "");
    },

    addAnyway: (state, at) =>
      at - state.at < SECOND_TAP_MS ? state : settle(state, at, "add-another"),

    tap: (state, name, at) => {
      const before = findOnList(items, name);
      const usual = suggestions.chips.find((chip) => chip.name === name)?.quantity ?? null;
      const outcome = entryFor().tap(name, usual, "ask");
      if (outcome.kind !== "taken-off" && outcome.kind !== "ticked-again") {
        return after(state, at, outcome, "");
      }
      const text = outcome.kind === "taken-off" ? `${name} taken off` : `${name} ticked again`;
      const quantity = before?.quantity ?? null;
      const undo = () => {
        entryFor().put({ name, quantity }, { onClash: "settle" });
        return true;
      };
      return stepped(state, at, { text, typed: "", undo });
    },

    undo: (state, text) => {
      const last = state.steps.at(-1);
      if (!last) return { state, text };
      const said = last.undo() ? `Undone: ${last.text}.` : "Someone changed it since.";
      return {
        state: { ...state, steps: state.steps.slice(0, -1), note: null, said },
        text: text.trim() ? text : last.typed,
      };
    },

    typing: (state) => {
      if (clash) open?.dismissClash();
      return state.note === null && state.said === "" ? state : { ...state, note: null, said: "" };
    },

    leave: () => open?.dismissClash(),
  };
}

function stepped(
  state: AddingState,
  at: number,
  step: AddStep,
  said: string = `${step.text}.`,
): AddingState {
  return { ...state, steps: [...state.steps, step], note: null, said, at };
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
  if (!item.checked) return `Already on the list: ${withAmount(item)}`;
  const { checkedBy } = item;
  const who = !checkedBy
    ? "Someone"
    : checkedBy.id === viewerId
      ? "You"
      : firstName(checkedBy.name);
  return `${who} ticked ${withAmount(item)}`;
}

function wordsFor(outcome: Exclude<Outcome, { kind: "clash" }>): string | null {
  switch (outcome.kind) {
    case "added":
      return `${outcome.name} added`;
    case "unticked":
      return `${outcome.item.name} unticked`;
    case "amount-set":
      return `${outcome.item.name} · ${outcome.amount}`;
    case "taken-off":
      return `${outcome.name} taken off`;
    case "ticked-again":
      return `${outcome.item.name} ticked again`;
    case "already-there":
      return null;
  }
}

function alreadyText(outcome: Outcome): string | null {
  return outcome.kind === "already-there"
    ? `Already on the list: ${withAmount(outcome.item)}`
    : null;
}

function takeBack(entry: ReturnType<typeof listEntry>, outcome: Outcome): boolean {
  return entry.undo([outcome]) > 0;
}

function leftAsIs(there: readonly NeededItem[]): { text: string; short: boolean } {
  const short = there.filter(({ mismatch }) => mismatch);
  const [first] = short.length === 1 ? short : there;
  if (!first) return { text: "", short: false };
  const name = first.onList?.name ?? first.name;
  if (short.length === 1)
    return { text: `${name} still ${first.onList?.quantity ?? 1}`, short: true };
  const text = there.length === 1 ? `${name} already there` : `${there.length} already there`;
  return { text, short: false };
}

function withAmount({ name, quantity }: { name: string; quantity: string | null }): string {
  return quantity ? `${name} · ${quantity}` : name;
}

function suggested(
  queryClient: QueryClient,
  { listId, viewer, now }: { listId: string | null; viewer: PersonSummary; now: Temporal.Instant },
): { chips: BuyAgainChip[]; label: string } {
  const history = queryClient.getQueryData(historyQuery().queryKey) ?? [];
  if (listId !== null && history.length > 0) {
    const row = buyAgainChips(queryClient, listId, viewer, { now, limit: MAX_CHIPS });
    return { chips: row.chips, label: row.label };
  }
  const entry = listId === null ? null : listEntry(queryClient, listId, viewer);
  const items = (listId && queryClient.getQueryData(listQuery(listId).queryKey)?.items) || [];
  const chips = COMMON_ITEMS.map((name) => ({
    name,
    quantity: null,
    added: entry?.status(name) === "added",
  })).filter(({ name, added }) => added || !findOnList(items, name));
  return { chips, label: "Common items" };
}
