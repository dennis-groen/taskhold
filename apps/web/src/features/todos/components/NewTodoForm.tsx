import { useId, useState, type FormEvent, type RefObject } from "react";

import { DuePicker } from "@/components/DuePicker.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import { CalendarBlankIcon, LockIcon, NoteIcon } from "@/components/icons.ts";
import { Tile } from "@/components/layout/AddSheet.tsx";
import { NameField } from "@/components/NameField.tsx";
import { SHEET_BODY } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { rowDueLabel, today as todayOnDevice } from "@/lib/dates.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { useTodos } from "../todos.hooks.ts";

type Open = "due" | "notes" | null;

/**
 * Adding a to-do, the same shape as adding a chore: the name typed big, then Due and Notes as
 * tiles. Due starts empty, as most to-dos have no date.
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
  const ids = { due: useId(), notes: useId() };
  const errors = useFieldErrors<"name">();
  const { add } = useTodos();
  const today = todayOnDevice();
  const [dueOn, setDueOn] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [open, setOpen] = useState<Open>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show({ field: "name", message: "Write what you need to do." }, nameRef.current);
      return;
    }
    // Shows in the list straight away; a failure shows as a notice
    add({ name: name.trim(), notes: notes.trim() || null, dueOn });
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

      <div className="mt-4 flex gap-2">
        <Tile
          icon={<CalendarBlankIcon aria-hidden weight="bold" className="size-4" />}
          label="Due"
          value={dueOn ? (rowDueLabel(dueOn, today) ?? "Today") : "No date"}
          open={open === "due"}
          onClick={() => setOpen((current) => (current === "due" ? null : "due"))}
          controls={ids.due}
        />
        <Tile
          icon={<NoteIcon aria-hidden weight="bold" className="size-4" />}
          label="Notes"
          value={notes.trim() ? notes.trim() : "None"}
          open={open === "notes"}
          onClick={() => setOpen((current) => (current === "notes" ? null : "notes"))}
          controls={ids.notes}
        />
      </div>

      {open === "due" && (
        <div id={ids.due} className="mt-3 border-t border-border pt-4">
          <DuePicker
            value={dueOn}
            today={today}
            optional
            onChange={setDueOn}
            onChosen={() => setOpen(null)}
          />
        </div>
      )}

      {open === "notes" && (
        <div id={ids.notes} className="mt-3 border-t border-border pt-4">
          <Textarea
            aria-label="Notes"
            placeholder="A phone number, an address, what to ask"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={1000}
            rows={3}
            className="rounded-xl px-4 py-3 text-base md:text-base"
          />
        </div>
      )}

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
