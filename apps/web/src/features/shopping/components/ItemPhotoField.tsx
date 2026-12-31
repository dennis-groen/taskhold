import { useRef, useState, type ChangeEvent, type RefObject } from "react";

import { cn } from "cn";

import { CameraIcon, WarningCircleIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

import {
  PHOTO_FIELD,
  noteOf,
  picked as pickedOut,
  picking,
  removed,
  statusOf,
  undone,
  type PhotoNote as Note,
} from "@taskhold/core/features/shopping/item-photo-field.ts";
import type { PhotoAdded } from "@taskhold/core/features/shopping/shopping-commands.ts";
import type { ShoppingItem } from "@taskhold/core/features/shopping/shopping.api.ts";
import { usePendingPhotoIds } from "@taskhold/core/features/shopping/shopping.hooks.ts";
import { useItemPhoto } from "../item-photo.hooks.ts";
import { PhotoViewer } from "./PhotoViewer.tsx";

export function ItemPhotoField({
  item,
  onAdd,
  onRemove,
  onPutBack,
}: {
  item: ShoppingItem;
  onAdd: (photo: Blob) => Promise<PhotoAdded>;
  onRemove: () => void;
  onPutBack: (photoId: string) => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const thumbnail = useRef<HTMLButtonElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const [field, setField] = useState(PHOTO_FIELD);
  const [viewing, setViewing] = useState(false);
  const pending = usePendingPhotoIds();
  const waiting = item.photoId !== null && pending.has(item.photoId);
  const busy = field.adding === "adding";

  async function picked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const before = item.photoId;
    setField(picking);
    const outcome = await onAdd(file);
    setField((current) => pickedOut(current, outcome, before));
    const added = outcome === "added";
    if (added && (document.activeElement === null || document.activeElement === document.body)) {
      requestAnimationFrame(() => thumbnail.current?.focus());
    }
  }

  const takeLabel = busy ? "Adding photo…" : item.photoId ? "Retake" : "Take photo";
  const take = (
    <Button
      type="button"
      variant="outline"
      size="xl"
      disabled={busy}
      onClick={() => camera.current?.click()}
      className="gap-2 rounded-2xl"
    >
      {busy ? <Spinner /> : <CameraIcon aria-hidden weight="bold" />}
      {takeLabel}
    </Button>
  );

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm leading-none font-semibold">Photo</legend>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => void picked(event)}
      />
      <input
        ref={library}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => void picked(event)}
      />
      {item.photoId ? (
        <div className="flex items-center gap-3">
          <Thumbnail
            ref={thumbnail}
            item={{ ...item, photoId: item.photoId }}
            onOpen={() => setViewing(true)}
          />
          <div className="flex min-w-0 flex-1 flex-col items-stretch justify-center gap-1">
            {take}
            <Button
              type="button"
              variant="ghost"
              size="lg"
              onClick={() => {
                setField(removed(item.photoId));
                onRemove();
                requestAnimationFrame(() => undo.current?.focus());
              }}
              className="text-muted-foreground"
            >
              Remove photo
            </Button>
          </div>
        </div>
      ) : (
        take
      )}
      <PhotoNote
        note={noteOf(field, item.photoId !== null, waiting)}
        onChoose={() => library.current?.click()}
        undoRef={undo}
        onUndo={() => {
          if (!field.undoable) return;
          onPutBack(field.undoable.photoId);
          setField(undone());
          requestAnimationFrame(() => thumbnail.current?.focus());
        }}
      />
      <output className="sr-only">{statusOf(field, waiting)}</output>
      <PhotoViewer item={viewing ? item : null} onClose={() => setViewing(false)} />
    </fieldset>
  );
}

function Thumbnail({
  ref,
  item,
  onOpen,
}: {
  ref: RefObject<HTMLButtonElement | null>;
  item: ShoppingItem & { photoId: string };
  onOpen: () => void;
}) {
  const { url, missing } = useItemPhoto(item.photoId);
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`Show the photo of ${item.name}`}
      className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-muted ring-1 ring-border outline-none dark:ring-input dark:focus-visible:ring-ring/80 transition-[scale] duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.96] motion-reduce:active:scale-100"
    >
      {url ? (
        <img src={url} alt="" className="size-full object-cover" />
      ) : missing ? (
        <WarningCircleIcon aria-hidden weight="duotone" className="size-8 text-muted-foreground" />
      ) : (
        <Spinner className="text-muted-foreground" />
      )}
    </button>
  );
}

const LINK =
  "relative font-semibold text-area-fg underline decoration-area-fg/40 underline-offset-2 outline-none after:absolute after:-inset-x-2 after:-inset-y-3.5 focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/80";

const NOTE = "mt-1.5 text-[0.8125rem] text-muted-foreground";

function PhotoNote({
  note,
  onChoose,
  undoRef,
  onUndo,
}: {
  note: Note;
  onChoose: () => void;
  undoRef: RefObject<HTMLButtonElement | null>;
  onUndo: () => void;
}) {
  const choose = (label: string) => (
    <button type="button" onClick={onChoose} className={LINK}>
      {label}
    </button>
  );
  switch (note.kind) {
    case "undo":
      return (
        <p className={NOTE}>
          {note.text}
          <button
            ref={undoRef}
            type="button"
            onClick={onUndo}
            aria-label={note.undoLabel}
            className={LINK}
          >
            Undo
          </button>
          {note.choose && <>, or {choose(note.choose)}</>}.
        </p>
      );
    case "unreadable":
      return (
        <p role="alert" className={cn(NOTE, "text-destructive")}>
          {note.text}
          {choose(note.choose)}.
        </p>
      );
    case "waiting":
      return <p className={NOTE}>{note.text}</p>;
    case "hint":
      return (
        <p className={NOTE}>
          {note.text}
          {choose(note.choose)}.
        </p>
      );
  }
}
