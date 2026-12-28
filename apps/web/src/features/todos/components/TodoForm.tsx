import { useId, useState, type FormEvent, type ReactNode, type RefObject } from "react";

import { NameField } from "@/components/NameField.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { draftOf } from "@/lib/repeat-and-due.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";

import type { TodoInput } from "../todos.api.ts";
import { TodoFields, type TodoDraft } from "./TodoFields.tsx";

/**
 * Changing a to-do: its name, then when it's due, its notes and how it repeats with the same tiles as
 * adding one (NewTodoForm).
 * `onSubmit` throws when saving fails; the form shows the message and keeps what was typed.
 */
export function TodoForm({
  initial,
  submitLabel,
  formRef,
  onSubmit,
  footer,
}: {
  initial: TodoInput;
  submitLabel: string;
  /** For the sheet to put focus in when the form opens (lib/form-focus.ts) */
  formRef: RefObject<HTMLFormElement | null>;
  onSubmit: (input: TodoInput) => void;
  /** Under Save, set apart: Delete */
  footer: ReactNode;
}) {
  const nameId = useId();
  const today = todayOnDevice();
  const [name, setName] = useState(initial.name);
  const [draft, setDraft] = useState<TodoDraft>(() => ({
    when: draftOf(initial),
    notes: initial.notes ?? "",
  }));
  const errors = useFieldErrors<"name">();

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

      <TodoFields value={draft} today={today} next="Next due" onChange={setDraft} />

      <div className="flex flex-col gap-2">
        <Button type="submit" size="xl" className="rounded-2xl">
          {submitLabel}
        </Button>
        {footer}
      </div>
    </form>
  );
}
