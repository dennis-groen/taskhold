import { useId, useState, type SubmitEvent, type ReactNode, type RefObject } from "react";

import { NameField } from "@/components/NameField.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { today as todayOnDevice } from "@taskhold/core/lib/dates.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import type { Chore, ChoreInput } from "@taskhold/core/features/chores/chores.api.ts";
import { ChoreFields, type Member } from "./ChoreFields.tsx";
import {
  choreDraftOf,
  choreInputOf,
  clearsHistory,
} from "@taskhold/core/features/chores/chore-draft.ts";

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
  formRef: RefObject<HTMLFormElement | null>;
  onSubmit: (input: ChoreInput) => void;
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
      notes: chore.notes,
    }),
  );
  const errors = useFieldErrors<"name">();
  const clears = clearsHistory(chore, draft.when.repeat);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show(
        { field: "name", message: "Give the chore a name." },
        event.currentTarget.querySelector('[name="name"]'),
      );
      return;
    }
    onSubmit(choreInputOf(name, draft));
  }

  return (
    <form
      ref={formRef}
      tabIndex={-1}
      noValidate
      onSubmit={submit}
      className="flex flex-col outline-none"
    >
      <Label htmlFor={nameId} className="mb-2">
        Chore
      </Label>
      <NameField
        id={nameId}
        name="name"
        placeholder="Take out the bins"
        value={name}
        onChange={(typed) => {
          setName(typed);
          errors.clear();
        }}
        maxLength={60}
        {...errors.describe("name")}
      />
      <FieldError error={errors.messageFor("name")} className="mt-2" />

      <div className="mt-4">
        <ChoreFields
          value={draft}
          members={members}
          viewerId={viewerId}
          today={today}
          next="Next due"
          onChange={setDraft}
        />
      </div>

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
