import { useId, useRef, useState, type SubmitEvent, type RefObject } from "react";

import { cn } from "cn";

import { FieldError } from "@/components/FieldError.tsx";
import { SHEET_BODY, Sheet, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { BasketIcon, MinusIcon, PlusIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { localDate, pastDayPhrase, today } from "@taskhold/core/lib/dates.ts";
import { formFocusTarget } from "@/lib/form-focus.ts";
import { youOrFirstName } from "@taskhold/core/lib/shared-with.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";

import { categorize, type Category } from "@taskhold/core/features/shopping/categories.ts";
import { stepQuantity } from "@taskhold/core/features/shopping/item-quantity.ts";
import type { ItemInput, PhotoAdded } from "@taskhold/core/features/shopping/shopping-commands.ts";
import type { ShoppingItem } from "@taskhold/core/features/shopping/shopping.api.ts";
import { useAisles } from "@taskhold/core/features/shopping/shopping.hooks.ts";
import { AislePicker } from "./AislePicker.tsx";
import { ItemPhotoField } from "./ItemPhotoField.tsx";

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
  item: ShoppingItem | null;
  listName: string;
  sortsIntoAisles: boolean;
  viewerId: string;
  onSave: (input: ItemInput) => void;
  onRemove: () => void;
  onClose: () => void;
  photo: PhotoActions;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [shown, setShown] = useState(item);
  if (item !== null && item !== shown) setShown(item);

  return (
    <Sheet open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        initialFocus={(openedBy) =>
          formFocusTarget(formRef.current, { forTyping: false, openedBy })
        }
      >
        {shown && (
          <EditItemForm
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
    </Sheet>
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
  const aisles = useAisles();
  const [picked, setPicked] = useState<Category | null>(null);
  const typedName = name.trim() || item.name;
  const aisle = picked ?? aisles.of(typedName);

  function submit(event: SubmitEvent<HTMLFormElement>) {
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
            className="h-12 rounded-xl px-4 text-base md:text-base"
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
              className="size-12 rounded-xl"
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
              className="h-12 min-w-0 flex-1 rounded-xl px-4 text-center text-base tabular-nums md:text-base"
            />
            <Button
              type="button"
              variant="outline"
              size="icon-xl"
              aria-label="One more"
              className="size-12 rounded-xl"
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

function aisleNote(name: string, picked: Category | null, current: Category): string | null {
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
