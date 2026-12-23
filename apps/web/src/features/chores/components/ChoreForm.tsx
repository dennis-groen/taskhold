import { useId, useState, type FormEvent, type ReactNode, type RefObject } from "react";

import { FieldError } from "@/components/FieldError.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import type { Chore, ChoreInput } from "../chores.api.ts";
import { clearsHistory } from "../repeat-and-due.ts";
import { ChoreFields, choreDraftOf, type Member } from "./ChoreFields.tsx";

/**
 * Changing a chore: its name, then who it's for, when it's due and how it repeats with the same
 * tiles as adding one. Says so before Save when saving would clear the chore's history.
 */
export function ChoreForm({
  chore,
  members,
  viewerId,
  formRef,
  onSubmit,
  footer,
}: {
  chore: Chore;
  members: Member[];
  viewerId: string;
  /** For the sheet to put focus in when the form opens (lib/form-focus.ts) */
  formRef: RefObject<HTMLFormElement | null>;
  onSubmit: (input: ChoreInput) => void;
  /** Under Save, set apart: Delete */
  footer: ReactNode;
}) {
  const nameId = useId();
  const today = todayOnDevice();
  const [name, setName] = useState(chore.name);
  const [draft, setDraft] = useState(() =>
    choreDraftOf({
      assigneeId: chore.assignee?.id ?? null,
      repeat: chore.repeat,
      dueOn: chore.dueOn,
    }),
  );
  const errors = useFieldErrors<"name">();
  const { assigneeId, when } = draft;
  const clears = clearsHistory(chore, when.repeat);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show(
        { field: "name", message: "Give the chore a name." },
        event.currentTarget.querySelector('[name="name"]'),
      );
      return;
    }
    // Shows straight away; a failure shows as a notice (see chores.changes.ts)
    onSubmit({ name: name.trim(), repeat: when.repeat, dueOn: when.dueOn, assigneeId });
  }

  return (
    <form
      ref={formRef}
      tabIndex={-1}
      noValidate
      onSubmit={submit}
      className="flex flex-col outline-none"
    >
      <Label htmlFor={nameId}>Chore</Label>
      <Input
        id={nameId}
        name="name"
        placeholder="Take out the bins"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          errors.clear();
        }}
        maxLength={60}
        autoComplete="off"
        {...errors.describe("name")}
        className="mt-2 mb-4 h-12 rounded-xl px-4 text-base md:text-base"
      />
      <FieldError error={errors.messageFor("name")} className="-mt-2 mb-4" />

      <ChoreFields
        value={draft}
        members={members}
        viewerId={viewerId}
        today={today}
        next="Next due"
        onChange={setDraft}
      />

      {/* Always there, so it's read out when it fills */}
      <p
        aria-live="polite"
        className={cn(
          clears ? "mt-4 rounded-xl bg-(--warn-tint) px-4 py-3 text-sm text-pretty" : "sr-only",
        )}
      >
        {clears &&
          "A one-off chore starts afresh: saving clears its history of who did it and when."}
      </p>

      <Button type="submit" size="xl" className="mt-5 rounded-2xl">
        Save changes
      </Button>
      {footer}
    </form>
  );
}
