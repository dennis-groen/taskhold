import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import {
  ArrowsDownUpIcon,
  BasketIcon,
  PencilSimpleIcon,
  NoteIcon,
  TagIcon,
  TrashIcon,
} from "@/components/icons.ts";
import { Sheet, SheetContent, SheetEyebrow, SheetHeader } from "@/components/layout/Sheet.tsx";
import { MoreMenu } from "@/components/MoreMenu.tsx";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { formFocusTarget } from "@/lib/form-focus.ts";

import { useManageLists } from "../shopping.hooks.ts";
import { ListNameForm } from "./ListNameForm.tsx";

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
  aisles,
  className,
}: {
  list: ListInfo;
  onSlab?: boolean;
  className?: string;
  /**
   * On the open list: whether it sorts into aisles, switching that, and opening its aisle order
   * (offered while it has aisles)
   */
  aisles?: { sorted: boolean; onSwitch: () => void; onSort: () => void };
  /**
   * On the list's own page: takes the person off it before it goes, so the page doesn't look for
   * what's gone. They're told it went, since they no longer see it go.
   */
  leaveList?: () => Promise<void>;
}) {
  const { remove, rename } = useManageLists();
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
          ...(aisles?.sorted
            ? [
                {
                  group: "edit" as const,
                  label: "Sort aisles",
                  icon: ArrowsDownUpIcon,
                  opensDialog: true,
                  onSelect: aisles.onSort,
                },
              ]
            : []),
          ...(aisles
            ? [
                {
                  group: "edit" as const,
                  label: aisles.sorted ? "Show A to Z" : "Show in aisles",
                  icon: aisles.sorted ? NoteIcon : TagIcon,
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

      <Sheet open={renaming} onOpenChange={setRenaming}>
        <SheetContent
          initialFocus={(openedBy) =>
            formFocusTarget(renameRef.current, { forTyping: true, openedBy })
          }
        >
          <SheetEyebrow icon={BasketIcon}>{list.name}</SheetEyebrow>
          <SheetHeader className="pt-1">
            <DrawerTitle>Rename list</DrawerTitle>
            <DrawerDescription>Everyone in your household sees the new name.</DrawerDescription>
          </SheetHeader>
          {/* Mounted only while open, so it starts from the current name each time */}
          {renaming && (
            <ListNameForm
              formRef={renameRef}
              listId={list.id}
              initialName={list.name}
              saveLabel="Save name"
              onSave={(name) => {
                // Shows straight away and is sent once there is a connection; a failure shows a
                // notice
                if (name !== list.name) rename(list.id, name);
                setRenaming(false);
              }}
            />
          )}
        </SheetContent>
      </Sheet>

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
