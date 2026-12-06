import { useId, useState, type FormEvent, type ReactNode, type RefObject } from "react";

import { FieldError } from "@/components/FieldError.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFieldErrors } from "@/lib/use-field-errors.ts";

import type { TodoInput } from "../todos.api.ts";
import { m } from "@/paraglide/messages.js";

const EMPTY: TodoInput = { name: "", notes: null, dueOn: null };

/**
 * What to do, an optional due date and optional notes. Used to add a to-do and to change one.
 * `onSubmit` throws when saving fails; the form shows the message and keeps what was typed.
 */
export function TodoForm({
  initial = EMPTY,
  submitLabel,
  formRef,
  onSubmit,
  footer,
}: {
  initial?: TodoInput;
  submitLabel: string;
  /** For the sheet to put focus in when the form opens (lib/form-focus.ts) */
  formRef?: RefObject<HTMLFormElement | null>;
  onSubmit: (input: TodoInput) => void;
  /** Extra actions under the submit button, e.g. Delete */
  footer?: ReactNode;
}) {
  const ids = { name: useId(), due: useId(), notes: useId() };
  const [name, setName] = useState(initial.name);
  const [dueOn, setDueOn] = useState(initial.dueOn ?? "");
  const [notes, setNotes] = useState(initial.notes ?? "");
  const errors = useFieldErrors<"name">();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show(
        { field: "name", message: m.todos_name_missing() },
        event.currentTarget.querySelector('[name="name"]'),
      );
      return;
    }
    // Shows straight away; a failure shows as a notice (see todos.changes.ts)
    onSubmit({ name: name.trim(), notes: notes.trim() || null, dueOn: dueOn || null });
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
        <Label htmlFor={ids.name}>{m.todos_todo()}</Label>
        <Input
          id={ids.name}
          name="name"
          placeholder={m.todos_name_placeholder()}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            errors.clear();
          }}
          maxLength={100}
          autoComplete="off"
          {...errors.describe("name")}
          className="h-12 rounded-xl px-4 text-base md:text-base"
        />
        <FieldError error={errors.messageFor("name")} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.due}>{m.todos_due()}</Label>
        <div className="flex gap-2">
          <Input
            id={ids.due}
            type="date"
            value={dueOn}
            onChange={(event) => setDueOn(event.target.value)}
            className="h-12 min-w-0 flex-1 rounded-xl px-4 text-base tabular-nums md:text-base"
          />
          {dueOn && (
            <Button type="button" variant="ghost" size="xl" onClick={() => setDueOn("")}>
              {m.due_group_anytime()}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.notes}>{m.todos_notes()}</Label>
        <Textarea
          id={ids.notes}
          placeholder={m.todos_notes_placeholder()}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={1000}
          rows={3}
          className="rounded-xl px-4 py-3 text-base md:text-base"
        />
      </div>

      <Button type="submit" size="xl">
        {submitLabel}
      </Button>
      {footer}
    </form>
  );
}
