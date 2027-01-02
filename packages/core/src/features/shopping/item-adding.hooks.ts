import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useState } from "react";

import type { PersonSummary } from "../../lib/shared-with.ts";

import type { BuyAgainChip } from "./buy-again-chips.ts";
import { itemAdding, NOTHING_ADDED, type AddingLine, type Submitted } from "./item-adding.ts";
import { useListVisit } from "./list-entry.hooks.ts";
import { historyQuery } from "./shopping.queries.ts";

export type AddingItems = {
  chips: BuyAgainChip[];
  chipsLabel: string;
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
  [text, setText]: [text: string, setText: (text: string) => void],
): AddingItems {
  // https://react.dev/reference/react-compiler/directives/use-no-memo
  "use no memo";
  const queryClient = useQueryClient();
  useListVisit(listId);
  useQuery(historyQuery());
  const [now] = useState(() => Temporal.Now.instant());
  const [state, setState] = useState(NOTHING_ADDED);
  const adding = itemAdding(queryClient, { listId, viewer, now });
  const leave = useEffectEvent(() => adding.leave());
  useEffect(() => () => leave(), []);

  const line = adding.line(state, text);
  return {
    chips: adding.chips,
    chipsLabel: adding.chipsLabel,
    line,
    button: adding.button(state, text),
    said: line?.kind === "asks" || line?.kind === "on-list" ? `${line.text}.` : state.said,
    started: state.steps.length > 0 || state.note !== null || line?.kind === "asks",
    submit: () => {
      const submitted = adding.submit(state, text, performance.now());
      setState(submitted.state);
      setText(submitted.text);
      return submitted.next;
    },
    addAnyway: () => setState(adding.addAnyway(state, performance.now())),
    tap: (name) => setState(adding.tap(state, name, performance.now())),
    undo: () => {
      const undone = adding.undo(state, text);
      setState(undone.state);
      setText(undone.text);
    },
    type: (typed) => {
      setState(adding.typing(state));
      setText(typed);
    },
    restart: () => {
      adding.leave();
      setState(NOTHING_ADDED);
    },
  };
}
