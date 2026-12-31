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

import { useManageLists } from "@taskhold/core/features/shopping/shopping.hooks.ts";
import { ListNameForm } from "./ListNameForm.tsx";

type ListInfo = { id: string; name: string; itemCount: number };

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
  aisles?: { sorted: boolean; onSwitch: () => void; onSort: () => void };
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
          {renaming && (
            <ListNameForm
              formRef={renameRef}
              listId={list.id}
              initialName={list.name}
              saveLabel="Save name"
              onSave={(name) => {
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
          remove(list, { leftItsPage: leaveList !== undefined });
        }}
      />
    </>
  );
}
