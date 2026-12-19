import { useRef, useState, type ChangeEvent } from "react";

import { cn } from "cn";

import { CameraIcon, WarningCircleIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

import type { PhotoAdded } from "../shopping-commands.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import { useItemPhoto, usePendingPhotoIds } from "../shopping.hooks.ts";
import { PhotoViewer } from "./PhotoViewer.tsx";

type Adding = "idle" | "adding" | "added" | "unreadable";

/**
 * The edit sheet's Photo: "Take photo" opens the camera on a phone (the file picker on a computer),
 * and the link under it the photo library. A photo saves as soon as it's taken, unlike the sheet's
 * other fields, since it's effort to take again. With one, its thumbnail opens it full screen, and
 * it can be retaken, or removed with Undo (which closes the sheet, so the toast is clear of Save).
 */
export function ItemPhotoField({
  item,
  onAdd,
  onRemove,
}: {
  item: ShoppingItem;
  /** Shrinks and adds the photo picked */
  onAdd: (photo: Blob) => Promise<PhotoAdded>;
  onRemove: () => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState<Adding>("idle");
  const [viewing, setViewing] = useState(false);
  const pending = usePendingPhotoIds();
  const waiting = item.photoId !== null && pending.has(item.photoId);
  const busy = adding === "adding";

  async function picked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // The same photo can be picked again after this
    event.target.value = "";
    if (!file) return;
    setAdding("adding");
    setAdding((await onAdd(file)) === "added" ? "added" : "unreadable");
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
          <Thumbnail item={{ ...item, photoId: item.photoId }} onOpen={() => setViewing(true)} />
          <div className="flex min-w-0 flex-1 flex-col items-stretch justify-center gap-1">
            {take}
            <Button
              type="button"
              variant="ghost"
              size="lg"
              onClick={onRemove}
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
        state={adding === "unreadable" ? "unreadable" : waiting ? "waiting" : "idle"}
        hasPhoto={item.photoId !== null}
        onChoose={() => library.current?.click()}
      />
      {/* What a screen reader hears as a photo goes on: the button's words change silently */}
      <output className="sr-only">{statusText(adding, waiting)}</output>
      <PhotoViewer item={viewing ? item : null} onClose={() => setViewing(false)} />
    </fieldset>
  );
}

function statusText(adding: Adding, waiting: boolean): string {
  if (adding === "adding") return "Adding photo…";
  if (adding !== "added") return "";
  return waiting ? "Photo saved on this phone" : "Photo added";
}

function Thumbnail({
  item,
  onOpen,
}: {
  item: ShoppingItem & { photoId: string };
  onOpen: () => void;
}) {
  const { url, missing } = useItemPhoto(item.photoId);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`Show the photo of ${item.name}`}
      className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-muted ring-1 ring-border outline-none transition-[scale] duration-150 ease-(--ease-out) ring-inset focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.96] motion-reduce:active:scale-100"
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

// Room above the line, so the link's 44px tap area stays clear of the button over it
const NOTE = "mt-1.5 text-[0.8125rem] text-muted-foreground";

/** The line under the photo: where it is, what went wrong, and the way to the photo library */
function PhotoNote({
  state,
  hasPhoto,
  onChoose,
}: {
  state: "idle" | "waiting" | "unreadable";
  hasPhoto: boolean;
  onChoose: () => void;
}) {
  const choose = (
    <button
      type="button"
      onClick={onChoose}
      className="relative font-semibold text-area-fg underline decoration-area-fg/40 underline-offset-2 outline-none after:absolute after:-inset-x-2 after:-inset-y-3.5 focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/80"
    >
      {hasPhoto ? "choose another" : "choose one from your photos"}
    </button>
  );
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
