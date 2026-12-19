import { useId, useRef, useState, type FormEvent, type RefObject } from "react";

import { cn } from "cn";

import { FieldError } from "@/components/FieldError.tsx";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { BasketIcon, MinusIcon, PlusIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { localDate, pastDayPhrase, today } from "@/lib/dates.ts";
import { formFocusTarget } from "@/lib/form-focus.ts";
import { youOrFirstName } from "@/lib/shared-with.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";

import { categorize, type Category } from "../categories.ts";
import { stepQuantity } from "../item-quantity.ts";
import type { ItemInput, PhotoAdded } from "../shopping-commands.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import { useAisles } from "../shopping.hooks.ts";
import { AislePicker } from "./AislePicker.tsx";
import { ItemPhotoField } from "./ItemPhotoField.tsx";

/**
 * Fix an item after adding it: its name, its quantity (− and + count it without the keyboard), the
 * aisle it goes in (for that name on every list; not on a plain list), its photo, or take it off the list. Saving closes
 * the sheet straight away; the change shows on the list at once and is sent like a tick, so it works
 * without signal too. A photo saves as it's taken, without Save.
 */
export function EditItemSheet({
  item,
  listName,
  sortsIntoAisles,
  viewerId,
  onSave,
  onRemove,
  onClose,
  photo,
}: {
  /** The item to change; null keeps the sheet closed */
  item: ShoppingItem | null;
  /** Shown above the item: "Groceries" */
  listName: string;
  /** False on a plain list, which has no Aisle field */
  sortsIntoAisles: boolean;
  viewerId: string;
  /** Gets the item's fields as typed in; what changed is worked out from them */
  onSave: (input: ItemInput) => void;
  onRemove: () => void;
  onClose: () => void;
  /** Adding and removing the item's photo, which happen at once */
  photo: PhotoActions;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  // Keeps showing the last item while the sheet slides away, instead of collapsing as it goes
  const [shown, setShown] = useState(item);
  if (item !== null && item !== shown) setShown(item);

  return (
    <Drawer open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        // On a phone the keyboard would cover the − and +, which are what you came for most of
        // the time, so nothing pops up until you tap a field
        initialFocus={(openedBy) =>
          formFocusTarget(formRef.current, { forTyping: false, openedBy })
        }
      >
        {shown && (
          <EditItemForm
            // Fresh fields for each item
            key={shown.id}
            item={shown}
            listName={listName}
            sortsIntoAisles={sortsIntoAisles}
            viewerId={viewerId}
            formRef={formRef}
            photo={photo}
            onSave={(input) => {
              onSave(input);
              onClose();
            }}
            onRemove={() => {
              onRemove();
              onClose();
            }}
          />
        )}
      </SheetContent>
    </Drawer>
  );
}

function EditItemForm({
  item,
  listName,
  sortsIntoAisles,
  viewerId,
  formRef,
  photo,
  onSave,
  onRemove,
}: {
  item: ShoppingItem;
  listName: string;
  sortsIntoAisles: boolean;
  viewerId: string;
  formRef: RefObject<HTMLFormElement | null>;
  photo: PhotoActions;
  onSave: (input: ItemInput) => void;
  onRemove: () => void;
}) {
  const ids = { name: useId(), quantity: useId() };
  const nameRef = useRef<HTMLInputElement>(null);
  const errors = useFieldErrors<"name">();
  const [name, setName] = useState(item.name);
  const [quantity, setQuantity] = useState(item.quantity ?? "");
  const fewer = stepQuantity(quantity, -1);
  const more = stepQuantity(quantity, 1);
  // Where the name, as typed, puts it, until an aisle is picked
  const aisles = useAisles();
  const [picked, setPicked] = useState<Category | null>(null);
  const typedName = name.trim() || item.name;
  const aisle = picked ?? aisles.of(typedName);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      errors.show({ field: "name", message: "Type what you need." }, nameRef.current);
      return;
    }
    const trimmedQuantity = quantity.trim() || null;
    onSave({ name: trimmedName, quantity: trimmedQuantity, ...(picked && { aisle: picked }) });
  }

  return (
    <>
      <SheetEyebrow icon={BasketIcon}>{listName}</SheetEyebrow>
      <DrawerTitle className="sr-only">Edit {item.name}</DrawerTitle>
      <DrawerDescription className="sr-only">
        Everyone in your household sees the change.
      </DrawerDescription>

      <form
        ref={formRef}
        tabIndex={-1}
        onSubmit={submit}
        className={cn(
          "flex flex-col gap-6 overflow-y-auto overscroll-contain outline-none",
          SHEET_BODY,
        )}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.name}>Item</Label>
          <Input
            id={ids.name}
            ref={nameRef}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              errors.clear();
            }}
            maxLength={100}
            autoComplete="off"
            enterKeyHint="done"
            {...errors.describe("name")}
            className="h-14 rounded-2xl border-transparent bg-muted px-4 text-lg font-semibold md:text-lg dark:bg-muted"
          />
          <FieldError error={errors.messageFor("name")} />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.quantity}>Amount</Label>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon-xl"
              aria-label="One fewer"
              className="size-14 rounded-2xl"
              aria-controls={ids.quantity}
              disabled={fewer === null}
              onClick={() => fewer !== null && setQuantity(fewer)}
            >
              <MinusIcon weight="bold" />
            </Button>
            <Input
              id={ids.quantity}
              placeholder="2, 500 g, a few"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              maxLength={20}
              autoComplete="off"
              enterKeyHint="done"
              className="h-14 min-w-0 flex-1 rounded-2xl border-transparent bg-muted px-4 text-center text-lg font-semibold tabular-nums md:text-lg dark:bg-muted"
            />
            <Button
              type="button"
              variant="outline"
              size="icon-xl"
              aria-label="One more"
              className="size-14 rounded-2xl"
              aria-controls={ids.quantity}
              disabled={more === null}
              onClick={() => more !== null && setQuantity(more)}
            >
              <PlusIcon weight="bold" />
            </Button>
          </div>
          <p className="text-[0.8125rem] text-muted-foreground">
            Optional. Anything goes: 2, 500 g, a few.
          </p>
        </div>

        {sortsIntoAisles && (
          <AislePicker
            aisle={aisle}
            usual={categorize(typedName)}
            note={aisleNote(typedName, picked, aisles.of(typedName))}
            onPick={setPicked}
          />
        )}

        <ItemPhotoField
          item={item}
          onAdd={(file) => photo.add(item.id, file)}
          onRemove={() => photo.remove(item.id)}
          onPutBack={(photoId) => photo.putBack(item.id, photoId)}
        />

        {item.addedBy && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <UserAvatar name={item.addedBy.name} image={null} size="sm" />
            {youOrFirstName(item.addedBy, viewerId)} added it{" "}
            {pastDayPhrase(localDate(item.createdAt), today())}
          </p>
        )}

        <div className="flex flex-col gap-2">
          <Button type="submit" size="xl">
            Save
          </Button>
          <Button type="button" variant="destructive-ghost" size="xl" onClick={onRemove}>
            Delete item
          </Button>
        </div>
      </form>
    </>
  );
}

type PhotoActions = {
  add: (itemId: string, picked: Blob) => Promise<PhotoAdded>;
  remove: (itemId: string) => void;
  putBack: (itemId: string, photoId: string) => void;
};

/** What a picked aisle will do once saved, or that the household already moved the item */
function aisleNote(name: string, picked: Category | null, current: Category): string | null {
  // Aisle names stay on one line: "Dairy & Eggs" never breaks after "Dairy"
  const [usual, now, chosen] = [categorize(name), current, picked].map(
    (aisle) => aisle?.replaceAll(" ", "\u00a0") ?? null,
  );
  if (chosen === null || chosen === now) {
    return now === usual ? null : `Your household moved ${name} here. It usually goes in ${usual}.`;
  }
  return chosen === usual
    ? `${name} goes back to ${usual}, its usual aisle, on every list, for everyone.`
    : `${name} goes in ${chosen} on every list from now on, for everyone.`;
}
