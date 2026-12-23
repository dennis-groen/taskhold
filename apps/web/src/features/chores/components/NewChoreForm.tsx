import { useState, type FormEvent, type RefObject } from "react";

import { BigTitleInput } from "@/components/layout/AddSheet.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import { SHEET_BODY } from "@/components/layout/Sheet.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { firstName, namesList } from "@/lib/shared-with.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { useManageChores } from "../chores.hooks.ts";
import { choreDraftOf } from "../repeat-and-due.ts";
import { ChoreFields, type Member } from "./ChoreFields.tsx";

/**
 * Adding a chore, made for the keyboard being up: the name typed big, then Who, Due and Repeat as
 * tiles (ChoreFields, as when changing one). Due starts on Today, which is how people use the +
 * button. The line by the button says who else will see it.
 */
export function NewChoreForm({
  members,
  viewerId,
  name,
  onNameChange,
  nameRef,
  onAdded,
}: {
  members: Member[];
  viewerId: string;
  /** Kept by the sheet, so switching to To-do keeps what's typed */
  name: string;
  onNameChange: (name: string) => void;
  nameRef: RefObject<HTMLInputElement | null>;
  onAdded: () => void;
}) {
  const errors = useFieldErrors<"name">();
  const { add } = useManageChores(members);
  const today = todayOnDevice();
  const [draft, setDraft] = useState(() =>
    choreDraftOf({ assigneeId: null, repeat: null, dueOn: today }),
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show({ field: "name", message: "Give the chore a name." }, nameRef.current);
      return;
    }
    const { assigneeId, when } = draft;
    // Shows in the list straight away; a failure shows as a notice
    add({ name: name.trim(), repeat: when.repeat, dueOn: when.dueOn, assigneeId });
    onAdded();
  }

  return (
    <form noValidate onSubmit={submit} className={cn(SHEET_BODY, "overflow-y-auto pt-3")}>
      <BigTitleInput
        ref={nameRef}
        aria-label="Chore"
        placeholder="Take out the bins"
        value={name}
        onChange={(event) => {
          onNameChange(event.target.value);
          errors.clear();
        }}
        maxLength={60}
        {...errors.describe("name")}
      />
      <FieldError error={errors.messageFor("name")} className="mt-1" />

      <div className="mt-4">
        <ChoreFields
          value={draft}
          members={members}
          viewerId={viewerId}
          today={today}
          next="First due"
          onChange={setDraft}
        />
      </div>

      <div className="mt-5 flex items-center gap-3">
        <WhoSeesIt others={members.filter((member) => member.id !== viewerId)} />
        <Button type="submit" size="xl" className="shrink-0 rounded-2xl px-6">
          Add chore
        </Button>
      </div>
    </form>
  );
}

/** Who else will see the chore, by face and name */
function WhoSeesIt({ others }: { others: Member[] }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-[600] text-muted-foreground">
      {others.length > 0 && (
        <span aria-hidden className="flex shrink-0">
          {others.slice(0, 3).map((member, index) => (
            <UserAvatar
              key={member.id}
              name={member.name}
              image={member.image}
              size="sm"
              className={cn("ring-2 ring-sheet", index > 0 && "-ml-1.5")}
            />
          ))}
        </span>
      )}
      <span className="min-w-0">
        {others.length > 0
          ? `${namesList(others.map((member) => firstName(member.name)))} will see it`
          : "Everyone who joins will see it"}
      </span>
    </span>
  );
}
