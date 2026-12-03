// What's wrong with a form, said once and next to the field to fix (apps/web/DESIGN.md, Forms).
// Show a problem and focus moves to its field; its message, a <FieldError> under the field, is
// read out as it appears (role="alert"), and the field points at it from then on. Focus moves
// before the message renders, so a screen reader reads the field, then the message, once each.
import { useId, useState } from "react";

/** One field's problem: which field, and what to do about it in plain words */
export type FieldProblem<Field extends string> = { field: Field; message: string };

export type FieldErrors<Field extends string> = {
  /** Says what's wrong under the field and moves focus to it */
  show: (problem: FieldProblem<Field>, element: Element | null | undefined) => void;
  /** Typing again clears the complaint; saving checks afresh */
  clear: () => void;
  /** Spread on the field's input: marks it invalid and points it at its message */
  describe: (field: Field) => {
    "aria-invalid": true | undefined;
    "aria-describedby": string | undefined;
  };
  /** For <FieldError> under the field: the message and its id, or null when the field is fine */
  messageFor: (field: Field) => { id: string; message: string } | null;
};

export function useFieldErrors<Field extends string>(): FieldErrors<Field> {
  const id = useId();
  const [problem, setProblem] = useState<FieldProblem<Field> | null>(null);
  const errorId = (field: Field) => `${id}-${field}`;
  return {
    show(next, element) {
      setProblem(next);
      if (element instanceof HTMLElement) element.focus();
    },
    clear: () => setProblem(null),
    describe(field) {
      const wrong = problem?.field === field;
      return {
        "aria-invalid": wrong || undefined,
        "aria-describedby": wrong ? errorId(field) : undefined,
      };
    },
    messageFor: (field) =>
      problem?.field === field ? { id: errorId(field), message: problem.message } : null,
  };
}
