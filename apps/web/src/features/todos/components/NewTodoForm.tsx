import { useId, useState, type FormEvent, type RefObject } from "react";

import { FieldError } from "@/components/FieldError.tsx";
import { CalendarBlankIcon, LockIcon, NoteIcon } from "@/components/icons.ts";
import { BigTitleInput, Choices, Tile } from "@/components/layout/AddSheet.tsx";
import { SHEET_BODY } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { rowDueLabel, today as todayOnDevice } from "@/lib/dates.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { useTodos } from "../todos.hooks.ts";
import { m } from "@/paraglide/messages.js";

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
  nameRef: RefObject<HTMLInputElement | null>;
  onAdded: () => void;
}) {
  const ids = { due: useId(), notes: useId() };
  const errors = useFieldErrors<"name">();
  const { add } = useTodos();
  const today = todayOnDevice();
  const tomorrow = Temporal.PlainDate.from(today).add({ days: 1 }).toString();
  const [dueOn, setDueOn] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [open, setOpen] = useState<Open>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show({ field: "name", message: m.todos_name_missing() }, nameRef.current);
      return;
    }
    // Shows in the list straight away; a failure shows as a notice
    add({ name: name.trim(), notes: notes.trim() || null, dueOn });
    onAdded();
  }

  return (
    <form noValidate onSubmit={submit} className={cn(SHEET_BODY, "pt-3")}>
      <BigTitleInput
        ref={nameRef}
        aria-label={m.todos_todo()}
        placeholder={m.todos_name_placeholder()}
        value={name}
        onChange={(event) => {
          onNameChange(event.target.value);
          errors.clear();
        }}
        maxLength={100}
        {...errors.describe("name")}
      />
      <FieldError error={errors.messageFor("name")} className="mt-1" />

      <div className="mt-4 flex gap-2">
        <Tile
          icon={<CalendarBlankIcon aria-hidden weight="bold" className="size-4" />}
          label={m.todos_due()}
          value={dueOn ? (rowDueLabel(dueOn, today) ?? m.due_group_today()) : m.due_group_anytime()}
          open={open === "due"}
          onClick={() => setOpen((current) => (current === "due" ? null : "due"))}
          controls={ids.due}
        />
        <Tile
          icon={<NoteIcon aria-hidden weight="bold" className="size-4" />}
          label={m.todos_notes()}
          value={notes.trim() ? notes.trim() : m.todos_none()}
          open={open === "notes"}
          onClick={() => setOpen((current) => (current === "notes" ? null : "notes"))}
          controls={ids.notes}
        />
      </div>

      {open === "due" && (
        <div id={ids.due} className="mt-3 border-t border-border pt-4">
          <Choices
            label={m.todos_due()}
            value={
              dueOn === today ? "today" : dueOn === tomorrow ? "tomorrow" : dueOn ? "on" : "none"
            }
            options={[
              { value: "none", label: m.due_group_anytime() },
              { value: "today", label: m.due_group_today() },
              { value: "tomorrow", label: m.row_due_tomorrow() },
            ]}
            onChange={(choice) => {
              setDueOn(choice === "today" ? today : choice === "tomorrow" ? tomorrow : null);
              setOpen(null);
            }}
          />
          <label className="mt-3 flex items-center gap-3 text-sm font-[650] text-muted-foreground">
            {m.todos_or_on()}
            <input
              type="date"
              value={dueOn ?? ""}
              onChange={(event) => setDueOn(event.target.value || null)}
              className="h-11 flex-1 rounded-xl bg-muted px-3 text-base text-foreground tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/80"
            />
          </label>
        </div>
      )}

      {open === "notes" && (
        <div id={ids.notes} className="mt-3 border-t border-border pt-4">
          <Textarea
            aria-label={m.todos_notes()}
            placeholder={m.todos_notes_placeholder()}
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
          {m.todos_only_you_will_see()}
        </span>
        <Button
          type="submit"
          size="xl"
          className="shrink-0 rounded-2xl bg-foreground px-6 text-background hover:bg-foreground/90"
        >
          {m.todos_add()}
        </Button>
      </div>
    </form>
  );
}
