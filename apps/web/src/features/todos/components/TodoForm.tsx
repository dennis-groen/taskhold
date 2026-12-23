import { useId, useState, type FormEvent, type ReactNode, type RefObject } from "react";

import { DuePicker } from "@/components/DuePicker.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";

import type { TodoInput } from "../todos.api.ts";

/**
 * What to do, an optional due date and optional notes. For changing one; NewTodoForm adds one.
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
  const ids = { name: useId(), notes: useId() };
  const [name, setName] = useState(initial.name);
  const [dueOn, setDueOn] = useState(initial.dueOn);
  const [notes, setNotes] = useState(initial.notes ?? "");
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
    onSubmit({ name: name.trim(), notes: notes.trim() || null, dueOn });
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
        <Label htmlFor={ids.name}>To-do</Label>
        <Input
          id={ids.name}
          name="name"
          placeholder="Call the dentist"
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

      <div>
        <p className="mb-2 text-sm font-semibold">Due</p>
        <DuePicker value={dueOn} today={todayOnDevice()} optional onChange={setDueOn} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.notes}>Notes</Label>
        <Textarea
          id={ids.notes}
          placeholder="A phone number, an address, what to ask"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={1000}
          rows={3}
          className="rounded-xl px-4 py-3 text-base md:text-base"
        />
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
