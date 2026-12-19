import { useRef, useState, type ChangeEvent, type RefObject } from "react";

import { cn } from "cn";

import { CameraIcon, WarningCircleIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

import type { PhotoAdded } from "../shopping-commands.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import { useItemPhoto, usePendingPhotoIds } from "../shopping.hooks.ts";
import { PhotoViewer } from "./PhotoViewer.tsx";

type Adding = "idle" | "adding" | "added" | "unreadable";
/** A photo just taken off the item, which Undo puts back */
type Undoable = { photoId: string; said: "removed" | "replaced" };

/**
 * The edit sheet's Photo: "Take photo" opens the camera on a phone (the file picker on a computer),
 * and the link under it the photo library. A photo saves as soon as it's taken, unlike the sheet's
 * other fields, since it's effort to take again. With one, its thumbnail opens it full screen, and
 * it can be retaken or removed. Undo for either is in the line under the photo, not a toast, which
 * would cover the sheet's Save; it lasts while the sheet is open (the API keeps the photo 10 minutes).
 */
export function ItemPhotoField({
  item,
  onAdd,
  onRemove,
  onPutBack,
}: {
  item: ShoppingItem;
  /** Shrinks and adds the photo picked */
  onAdd: (photo: Blob) => Promise<PhotoAdded>;
  onRemove: () => void;
  onPutBack: (photoId: string) => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const thumbnail = useRef<HTMLButtonElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState<Adding>("idle");
  const [viewing, setViewing] = useState(false);
  const [undoable, setUndoable] = useState<Undoable | null>(null);
  const pending = usePendingPhotoIds();
  const waiting = item.photoId !== null && pending.has(item.photoId);
  const busy = adding === "adding";

  async function picked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // The same photo can be picked again after this
    event.target.value = "";
    if (!file) return;
    const before = item.photoId;
    setAdding("adding");
    const added = (await onAdd(file)) === "added";
    setAdding(added ? "added" : "unreadable");
    if (added) setUndoable(before ? { photoId: before, said: "replaced" } : null);
    // The button was disabled meanwhile, which drops focus: give it to the new photo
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
                if (item.photoId) setUndoable({ photoId: item.photoId, said: "removed" });
                setAdding("idle");
                onRemove();
                // This button goes with the photo: focus moves to the way back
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
        state={noteState(adding, undoable, waiting)}
        hasPhoto={item.photoId !== null}
        waiting={waiting}
        onChoose={() => library.current?.click()}
        undoRef={undo}
        onUndo={() => {
          if (!undoable) return;
          onPutBack(undoable.photoId);
          setUndoable(null);
          setAdding("idle");
          // The Undo goes; the photo it brought back takes focus
          requestAnimationFrame(() => thumbnail.current?.focus());
        }}
      />
      {/* What a screen reader hears as a photo goes on: the button's words change silently */}
      <output className="sr-only">{statusText(adding, undoable, waiting)}</output>
      <PhotoViewer item={viewing ? item : null} onClose={() => setViewing(false)} />
    </fieldset>
  );
}

type NoteState = "idle" | "waiting" | "unreadable" | "removed" | "replaced";

function noteState(adding: Adding, undoable: Undoable | null, waiting: boolean): NoteState {
  if (adding === "unreadable") return "unreadable";
  if (undoable) return undoable.said;
  return waiting ? "waiting" : "idle";
}

/** What comes before Undo: what happened, and that a retake hasn't uploaded yet */
function undoWords(state: "removed" | "replaced", waiting: boolean): string {
  if (state === "removed") return "Photo removed. ";
  return waiting
    ? "Saved on this phone. Your household sees it once it uploads. "
    : "New photo saved. ";
}

/** Everything the field says to a screen reader, through one live region that's always there */
function statusText(adding: Adding, undoable: Undoable | null, waiting: boolean): string {
  if (adding === "adding") return "Adding photo…";
  if (undoable) return undoable.said === "removed" ? "Photo removed" : "New photo saved";
  if (adding !== "added") return "";
  return waiting ? "Photo saved on this phone" : "Photo added";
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

// The note's links: the area's colour, underlined, with a 44px tap area around the words
const LINK =
  "relative font-semibold text-area-fg underline decoration-area-fg/40 underline-offset-2 outline-none after:absolute after:-inset-x-2 after:-inset-y-3.5 focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/80";

// Room above the line, so the link's 44px tap area stays clear of the button over it
const NOTE = "mt-1.5 text-[0.8125rem] text-muted-foreground";

/** The line under the photo: where it is, what went wrong, and the way to the photo library */
function PhotoNote({
  state,
  hasPhoto,
  waiting,
  onChoose,
  undoRef,
  onUndo,
}: {
  state: NoteState;
  waiting: boolean;
  hasPhoto: boolean;
  onChoose: () => void;
  undoRef: RefObject<HTMLButtonElement | null>;
  onUndo: () => void;
}) {
  const choose = (
    <button type="button" onClick={onChoose} className={LINK}>
      {hasPhoto ? "choose another" : "choose one from your photos"}
    </button>
  );
  if (state === "removed" || state === "replaced") {
    // The live region above says it; this is what's seen
    return (
      <p className={NOTE}>
        {undoWords(state, waiting)}
        <button
          ref={undoRef}
          type="button"
          onClick={onUndo}
          aria-label={state === "removed" ? "Undo removing the photo" : "Undo the new photo"}
          className={LINK}
        >
          Undo
        </button>
        {state === "removed" && <>, or {choose}</>}.
      </p>
    );
  }
  if (state === "unreadable") {
    return (
      <p role="alert" className={cn(NOTE, "text-destructive")}>
        Couldn't read that photo. Take it again, or {choose}.
      </p>
    );
  }
  if (state === "waiting") {
    return <p className={NOTE}>Saved on this phone. Your household sees it once it uploads.</p>;
  }
  return (
    <p className={NOTE}>
      {hasPhoto ? "Everyone in your household sees it. Or " : "Saves as soon as you take it. Or "}
      {choose}.
    </p>
  );
}
