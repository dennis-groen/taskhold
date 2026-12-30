import { useId, useState } from "react";

export type FieldProblem<Field extends string> = { field: Field; message: string };

export type FieldErrors<Field extends string> = {
  show: (problem: FieldProblem<Field>, element: Element | null | undefined) => void;
  clear: () => void;
  describe: (field: Field) => {
    "aria-invalid": true | undefined;
    "aria-describedby": string | undefined;
  };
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
