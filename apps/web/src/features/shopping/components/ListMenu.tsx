import { useId, useRef, useState, type FormEvent, type RefObject } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import {
  ArrowsDownUpIcon,
  BasketIcon,
  ListChecksIcon,
  PencilSimpleIcon,
  TrashIcon,
} from "@/components/icons.ts";
import { SHEET_BODY, SheetContent, SheetHeader } from "@/components/layout/Sheet.tsx";
import { MoreMenu } from "@/components/MoreMenu.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formFocusTarget } from "@/lib/form-focus.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { useManageLists } from "../shopping.hooks.ts";

type ListInfo = { id: string; name: string; itemCount: number };

/**
 * A list's ⋯ menu: Rename list opens a sheet, Delete list… asks first. On a list row in the
 * overview, and on the open list's bar, where it can also turn aisles off or on, and Sort aisles
 * is offered while the list has them.
 */
export function ListMenu({
  list,
  onSlab = false,
  leaveList,
  onSortAisles,
  aisles,
  className,
}: {
  list: ListInfo;
  onSlab?: boolean;
  className?: string;
  /** Opens the list's aisle order, while it has aisles; left out where the list isn't open */
  onSortAisles?: () => void;
  /** Whether the open list sorts into aisles, and switching that; left out where it isn't open */
  aisles?: { sorted: boolean; onSwitch: () => void };
  /**
   * On the list's own page: takes the person off it before it goes, so the page doesn't look for
   * what's gone. They're told it went, since they no longer see it go.
   */
  leaveList?: () => Promise<void>;
}) {
  const { remove } = useManageLists();
  const [renaming, setRenaming] = useState(false);
  const renameRef = useRef<HTMLFormElement>(null);
  const [deleting, setDeleting] = useState(false);
  const count = list.itemCount;

  return (
    <>
      <MoreMenu
        label={`More for ${list.name}`}
        onSlab={onSlab}
        className={className}
        items={[
          {
            group: "edit",
            label: "Rename list",
            icon: PencilSimpleIcon,
            onSelect: () => setRenaming(true),
          },
          ...(onSortAisles && aisles?.sorted !== false
            ? [
                {
                  group: "edit" as const,
                  label: "Sort aisles",
                  icon: ArrowsDownUpIcon,
                  opensDialog: true,
                  onSelect: onSortAisles,
                },
              ]
            : []),
          ...(aisles
            ? [
                {
                  group: "edit" as const,
                  label: aisles.sorted ? "Don't sort into aisles" : "Sort into aisles",
                  icon: aisles.sorted ? ListChecksIcon : BasketIcon,
                  onSelect: aisles.onSwitch,
                },
              ]
            : []),
          {
            group: "danger",
            label: "Delete list",
            icon: TrashIcon,
            opensDialog: true,
            onSelect: () => setDeleting(true),
          },
        ]}
      />

      <Drawer open={renaming} onOpenChange={setRenaming}>
        <SheetContent
          initialFocus={(openedBy) =>
            formFocusTarget(renameRef.current, { forTyping: true, openedBy })
          }
        >
          <SheetHeader>
            <DrawerTitle>Rename list</DrawerTitle>
            <DrawerDescription>Everyone in your household sees the new name.</DrawerDescription>
          </SheetHeader>
          {/* Mounted only while open, so it starts from the current name each time */}
          {renaming && (
            <RenameForm list={list} formRef={renameRef} onDone={() => setRenaming(false)} />
          )}
        </SheetContent>
      </Drawer>

      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${list.name}?`}
        description={
          count === 0
            ? "The list goes away for everyone in your household."
            : `The list and its ${count === 1 ? "item" : `${count} items`} go away for everyone in your household.`
        }
        confirmLabel="Delete list"
        destructive
        onConfirm={async () => {
          await leaveList?.();
          // Gone from the overview straight away, and sent once there is a connection
          remove(list, { leftItsPage: leaveList !== undefined });
        }}
      />
    </>
  );
}

function RenameForm({
  list,
  formRef,
  onDone,
}: {
  list: ListInfo;
  formRef: RefObject<HTMLFormElement | null>;
  onDone: () => void;
}) {
  const { rename } = useManageLists();
  const nameId = useId();
  const [name, setName] = useState(list.name);
  const errors = useFieldErrors<"name">();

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
    // Shows straight away and is sent once there is a connection; a failure shows a notice
    if (trimmed !== list.name) rename(list.id, trimmed);
    onDone();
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
          maxLength={60}
          autoComplete="off"
          enterKeyHint="done"
          {...errors.describe("name")}
          className="h-14 rounded-2xl border-0 bg-muted px-4 text-[1.0625rem] md:text-[1.0625rem]"
        />
        <FieldError error={errors.messageFor("name")} />
      </div>
      <Button type="submit" size="xl">
        Save name
      </Button>
    </form>
  );
}
