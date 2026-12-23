import { useQuery } from "@tanstack/react-query";
import { useId, useState, type FormEvent, type RefObject } from "react";

import { FieldError } from "@/components/FieldError.tsx";
import { SHEET_BODY } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { listNamed, MAX_LIST_NAME } from "../dock-typing.ts";
import { listsQuery } from "../shopping.queries.ts";

/**
 * A sheet's field for a list's name, new or changed. Two lists may share a name, but it's usually a
 * slip, so it says when the household has one called that, and can open it instead.
 */
export function ListNameForm({
  formRef,
  listId = null,
  initialName = "",
  saveLabel,
  onSave,
  onOpen,
}: {
  formRef: RefObject<HTMLFormElement | null>;
  /** The list being renamed, whose own name doesn't count; null for a new one */
  listId?: string | null;
  initialName?: string;
  saveLabel: string;
  onSave: (name: string) => void;
  /** Opens the list that has the name already */
  onOpen?: (listId: string) => void;
}) {
  const nameId = useId();
  const { data: lists = [] } = useQuery(listsQuery());
  const [name, setName] = useState(initialName);
  const errors = useFieldErrors<"name">();
  const taken = listNamed(
    lists.filter((list) => list.id !== listId),
    name,
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      errors.show(
        { field: "name", message: "Give the list a name." },
        event.currentTarget.querySelector('[name="name"]'),
      );
      return;
    }
    onSave(trimmed);
  }

  return (
    <form
      ref={formRef}
      tabIndex={-1}
      noValidate
      onSubmit={submit}
      className={cn("flex flex-col gap-6 outline-none", SHEET_BODY)}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={nameId}>Name</Label>
        <Input
          id={nameId}
          name="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            errors.clear();
          }}
          maxLength={MAX_LIST_NAME}
          autoComplete="off"
          enterKeyHint="done"
          {...errors.describe("name")}
          className="h-14 rounded-2xl border-0 bg-muted px-4 text-[1.0625rem] md:text-[1.0625rem]"
        />
        <FieldError error={errors.messageFor("name")} />
        <output className="text-sm text-muted-foreground">
          {taken && `You already have a list called ${taken.name}.`}
        </output>
      </div>
      <div className="flex flex-col gap-2">
        {taken && onOpen && (
          <Button type="button" size="xl" onClick={() => onOpen(taken.id)}>
            <span className="truncate">Open {taken.name}</span>
          </Button>
        )}
        <Button type="submit" size="xl" variant={taken && onOpen ? "secondary" : "default"}>
          {taken && onOpen ? "Make another" : saveLabel}
        </Button>
      </div>
    </form>
  );
}
