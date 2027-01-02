import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useState } from "react";

import type { PersonSummary } from "../../lib/shared-with.ts";

import type { BuyAgainChip } from "./buy-again-chips.ts";
import {
  itemAdding,
  NOTHING_ADDED,
  type AddingLine,
  type AddingState,
  type Submitted,
} from "./item-adding.ts";
import { useListVisit } from "./list-entry.hooks.ts";
import { historyQuery } from "./shopping.queries.ts";

export type AddingItems = {
  chips: BuyAgainChip[];
  chipsLabel: string;
  chipsToggle: boolean;
  line: AddingLine | null;
  button: string;
  said: string;
  started: boolean;
  submit: () => Submitted["next"];
  addAnyway: () => void;
  tap: (name: string) => void;
  undo: () => void;
  type: (text: string) => void;
  restart: () => void;
};

export function useAddingItems(
  listId: string | null,
  viewer: PersonSummary,
  { text, onChange }: { text: string; onChange: (words: { text: string; asked: string }) => void },
): AddingItems {
  // https://react.dev/reference/react-compiler/directives/use-no-memo
  "use no memo";
  const queryClient = useQueryClient();
  useListVisit(listId);
  useQuery(historyQuery());
  const [now] = useState(() => Temporal.Now.instant());
  const [state, setState] = useState(NOTHING_ADDED);
  const adding = itemAdding(queryClient, { listId, viewer, now, text });
  const leave = useEffectEvent(() => adding.leave());
  useEffect(() => () => leave(), []);

  function become(next: AddingState, words = text) {
    setState(next);
    onChange({ text: words, asked: next.asked });
  }
  const line = adding.line(state);
  return {
    chips: adding.chips,
    chipsLabel: adding.chipsLabel,
    chipsToggle: adding.chipsToggle,
    line,
    button: adding.button(state),
    said: line?.kind === "asks" || line?.kind === "on-list" ? `${line.text}.` : state.said,
    started: state.steps.length > 0 || state.note !== null || line?.kind === "asks",
    submit: () => {
      const submitted = adding.submit(state, performance.now());
      become(submitted.state, submitted.text);
      return submitted.next;
    },
    addAnyway: () => become(adding.addAnyway(state, performance.now())),
    tap: (name) => {
      const tapped = adding.tap(state, name, performance.now());
      become(tapped.state, tapped.text);
    },
    undo: () => {
      const undone = adding.undo(state);
      become(undone.state, undone.text);
    },
    type: (typed) => become(adding.typing(state), typed),
    restart: () => {
      adding.leave();
      become(NOTHING_ADDED, text.trim() ? text : state.asked);
    },
  };
}
