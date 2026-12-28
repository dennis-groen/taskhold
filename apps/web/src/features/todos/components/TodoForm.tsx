import { useId, useState, type FormEvent, type ReactNode, type RefObject } from "react";

import { NameField } from "@/components/NameField.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { draftOf } from "@/lib/repeat-and-due.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { forgetsLastDone } from "../todo-actions.ts";
import type { Todo, TodoInput } from "../todos.api.ts";
import { TodoFields, type TodoDraft } from "./TodoFields.tsx";

/**
 * Changing a to-do: its name, then when it's due, its notes and how it repeats with the same tiles as
 * adding one (NewTodoForm).
 * `onSubmit` throws when saving fails; the form shows the message and keeps what was typed.
 */
export function TodoForm({
  todo,
  submitLabel,
  formRef,
  onSubmit,
  footer,
}: {
  /** The to-do to change, as it was when the form opened */
  todo: Todo;
  submitLabel: string;
  /** For the sheet to put focus in when the form opens (lib/form-focus.ts) */
  formRef: RefObject<HTMLFormElement | null>;
  onSubmit: (input: TodoInput) => void;
  /** Under Save, set apart: Delete */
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show(
        { field: "name", message: "Write what you need to do." },
        event.currentTarget.querySelector('[name="name"]'),
      );
      return;
    }
    // Shows straight away; a failure shows as a notice (see todos.changes.ts)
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
        {/* Always there, so it's read out when it fills */}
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
