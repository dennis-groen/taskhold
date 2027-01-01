import { useState, type SubmitEvent, type RefObject } from "react";

import { NameField } from "@/components/NameField.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import { SHEET_BODY } from "@/components/layout/Sheet.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { today as todayOnDevice } from "@taskhold/core/lib/dates.ts";
import { firstName, namesList } from "@taskhold/core/lib/shared-with.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { useManageChores } from "@taskhold/core/features/chores/chores.hooks.ts";
import { ChoreFields, type Member } from "./ChoreFields.tsx";
import { choreDraftOf, choreInputOf } from "@taskhold/core/features/chores/chore-draft.ts";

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
  name: string;
  onNameChange: (name: string) => void;
  nameRef: RefObject<HTMLElement | null>;
  onAdded: () => void;
}) {
  const errors = useFieldErrors<"name">();
  const { add } = useManageChores(members);
  const today = todayOnDevice();
  const [draft, setDraft] = useState(() =>
    choreDraftOf({ assigneeId: null, repeat: null, dueOn: today, notes: null }),
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show({ field: "name", message: "Give the chore a name." }, nameRef.current);
      return;
    }
    add(choreInputOf(name, draft));
    onAdded();
  }

  return (
    <form noValidate onSubmit={submit} className={cn(SHEET_BODY, "overflow-y-auto pt-3")}>
      <NameField
        big
        inputRef={nameRef}
        aria-label="Chore"
        placeholder="Take out the bins"
        value={name}
        onChange={(typed) => {
          onNameChange(typed);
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
