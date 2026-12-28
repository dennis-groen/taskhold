import { useState, type FormEvent, type RefObject } from "react";

import { FieldError } from "@/components/FieldError.tsx";
import { LockIcon } from "@/components/icons.ts";
import { NameField } from "@/components/NameField.tsx";
import { SHEET_BODY } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { draftOf } from "@/lib/repeat-and-due.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { useTodos } from "../todos.hooks.ts";
import { TodoFields, type TodoDraft } from "./TodoFields.tsx";

/**
 * Adding a to-do, the same shape as adding a chore: the name typed big, then Due, Notes and
 * Repeat as tiles (TodoFields, as when changing one). Due starts empty, as most to-dos have no date.
 */
export function NewTodoForm({
  name,
  onNameChange,
  nameRef,
  onAdded,
}: {
  /** Kept by the sheet, so switching to Chore keeps what's typed */
  name: string;
  onNameChange: (name: string) => void;
  nameRef: RefObject<HTMLElement | null>;
  onAdded: () => void;
}) {
  const errors = useFieldErrors<"name">();
  const { add } = useTodos();
  const today = todayOnDevice();
  const [draft, setDraft] = useState<TodoDraft>(() => ({
    when: draftOf({ repeat: null, dueOn: null }),
    notes: "",
  }));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show({ field: "name", message: "Write what you need to do." }, nameRef.current);
      return;
    }
    // Shows in the list straight away; a failure shows as a notice
    const { when, notes } = draft;
    add({
      name: name.trim(),
      notes: notes.trim() || null,
      dueOn: when.dueOn,
      repeat: when.repeat,
    });
    onAdded();
  }

  return (
    <form noValidate onSubmit={submit} className={cn(SHEET_BODY, "overflow-y-auto pt-3")}>
      <NameField
        big
        inputRef={nameRef}
        aria-label="To-do"
        placeholder="Call the dentist"
        value={name}
        onChange={(typed) => {
          onNameChange(typed);
          errors.clear();
        }}
        maxLength={100}
        {...errors.describe("name")}
      />
      <FieldError error={errors.messageFor("name")} className="mt-1" />

      <div className="mt-4">
        <TodoFields value={draft} today={today} next="First due" onChange={setDraft} />
      </div>

      <div className="mt-5 flex items-center gap-3">
        <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-[600] text-muted-foreground">
          <LockIcon aria-hidden weight="bold" className="size-4 shrink-0" />
          Only you will see it
        </span>
        <Button
          type="submit"
          size="xl"
          className="shrink-0 rounded-2xl bg-foreground px-6 text-background hover:bg-foreground/90"
        >
          Add to-do
        </Button>
      </div>
    </form>
  );
}
