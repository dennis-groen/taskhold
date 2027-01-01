import { useId, useState, type SubmitEvent, type ReactNode, type RefObject } from "react";

import { NameField } from "@/components/NameField.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { today as todayOnDevice } from "@taskhold/core/lib/dates.ts";
import { draftOf } from "@taskhold/core/lib/repeat-and-due.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { forgetsLastDone } from "@taskhold/core/features/todos/todo-actions.ts";
import type { Todo, TodoInput } from "@taskhold/core/features/todos/todos.api.ts";
import { TodoFields, type TodoDraft } from "./TodoFields.tsx";

export function TodoForm({
  todo,
  submitLabel,
  formRef,
  onSubmit,
  footer,
}: {
  todo: Todo;
  submitLabel: string;
  formRef: RefObject<HTMLFormElement | null>;
  onSubmit: (input: TodoInput) => void;
  footer: ReactNode;
}) {
  const nameId = useId();
  const today = todayOnDevice();
  const [name, setName] = useState(todo.name);
  const [draft, setDraft] = useState<TodoDraft>(() => ({
    when: draftOf({ repeat: todo.repeat ?? null, dueOn: todo.dueOn }),
    notes: todo.notes ?? "",
  }));
  const errors = useFieldErrors<"name">();
  const forgets = forgetsLastDone(todo, draft.when.repeat);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show(
        { field: "name", message: "Write what you need to do." },
        event.currentTarget.querySelector('[name="name"]'),
      );
      return;
    }
    const { when, notes } = draft;
    onSubmit({
      name: name.trim(),
      notes: notes.trim() || null,
      dueOn: when.dueOn,
      repeat: when.repeat,
    });
  }

  return (
    <form
      ref={formRef}
      tabIndex={-1}
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-6 outline-none"
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>To-do</Label>
        <NameField
          id={nameId}
          name="name"
          placeholder="Call the dentist"
          value={name}
          onChange={(typed) => {
            setName(typed);
            errors.clear();
          }}
          maxLength={100}
          {...errors.describe("name")}
        />
        <FieldError error={errors.messageFor("name")} />
      </div>

      <div>
        <TodoFields value={draft} today={today} next="Next due" onChange={setDraft} />
        <p
          aria-live="polite"
          className={cn(
            forgets ? "mt-4 rounded-xl bg-(--warn-tint) px-4 py-3 text-sm text-pretty" : "sr-only",
          )}
        >
          {forgets && "It stays open on its due date. Saving forgets when it was last done."}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Button type="submit" size="xl" className="rounded-2xl">
          {submitLabel}
        </Button>
        {footer}
      </div>
    </form>
  );
}
