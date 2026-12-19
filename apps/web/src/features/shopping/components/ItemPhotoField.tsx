import { useRef, useState, type ChangeEvent } from "react";

import { CameraIcon, WarningCircleIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

import type { PhotoAdded } from "../shopping-commands.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import { useItemPhoto, usePendingPhotoIds } from "../shopping.hooks.ts";
import { PhotoViewer } from "./PhotoViewer.tsx";

/**
 * The edit sheet's Photo: "Take photo" opens the camera on a phone (the file picker on a computer),
 * and the link under it the photo library. A photo saves as soon as it's taken, unlike the sheet's
 * other fields, since it's effort to take again. With one, its thumbnail opens it full screen, and
 * it can be retaken or removed.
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
  const [adding, setAdding] = useState<"no" | "yes" | "unreadable">("no");
  const [viewing, setViewing] = useState(false);
  const pending = usePendingPhotoIds();
  const waiting = item.photoId !== null && pending.has(item.photoId);

  async function picked(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // The same photo can be picked again after this
    event.target.value = "";
    if (!file) return;
    setAdding("yes");
    setAdding((await onAdd(file)) === "added" ? "no" : "unreadable");
  }

  const pickers = (
    <>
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
    </>
  );

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm leading-none font-semibold">Photo</legend>
      {pickers}
      {item.photoId ? (
        <div className="flex items-center gap-3">
          <Thumbnail item={{ ...item, photoId: item.photoId }} onOpen={() => setViewing(true)} />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={adding === "yes"}
              onClick={() => camera.current?.click()}
              className="gap-2"
            >
              {adding === "yes" ? <Spinner /> : <CameraIcon aria-hidden weight="bold" />}
              Retake
            </Button>
            <Button
              type="button"
              variant="destructive-ghost"
              size="lg"
              onClick={onRemove}
              className="-ml-3"
            >
              Remove photo
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="xl"
          disabled={adding === "yes"}
          onClick={() => camera.current?.click()}
          className="gap-2 rounded-2xl"
        >
          {adding === "yes" ? <Spinner /> : <CameraIcon aria-hidden weight="bold" />}
          {adding === "yes" ? "Adding photo…" : "Take photo"}
        </Button>
      )}
      <PhotoNote
        state={adding === "unreadable" ? "unreadable" : waiting ? "waiting" : "idle"}
        hasPhoto={item.photoId !== null}
        onChoose={() => library.current?.click()}
      />
      <PhotoViewer item={viewing ? item : null} onClose={() => setViewing(false)} />
    </fieldset>
  );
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
      className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-muted outline-none transition-[scale] duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.96] motion-reduce:active:scale-100"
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
      <p role="alert" className="text-[0.8125rem] text-destructive">
        Couldn't read that photo. Try another, or {choose}.
      </p>
    );
  }
  return (
    <p className="text-[0.8125rem] text-muted-foreground">
      {state === "waiting"
        ? "Saved on this phone. It uploads when you're back online. "
        : hasPhoto
          ? "Everyone in your household sees it. Or "
          : "Saved straight away, for when you're at the shop. Or "}
      {state === "waiting" ? null : choose}
      {state === "waiting" ? null : "."}
    </p>
  );
}
