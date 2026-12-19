// What the edit sheet's Photo field (components/ItemPhotoField.tsx) is doing and says: a photo
// being added, one that couldn't be read, and the Undo it offers after Remove photo or Retake. Undo
// lives in the field's own line rather than a toast, which would cover the sheet's Save, and lasts
// while the sheet is open (the API keeps a photo taken off its item for 10 minutes). The component
// only hands this its events.
import type { PhotoAdded } from "./shopping-commands.ts";

/** A photo just taken off the item, which Undo puts back */
export type Undoable = { photoId: string; said: "removed" | "replaced" };

export type PhotoField = {
  adding: "idle" | "adding" | "added" | "unreadable";
  undoable: Undoable | null;
};

export const PHOTO_FIELD: PhotoField = { adding: "idle", undoable: null };

/** A photo was picked and is being shrunk and put on the item */
export function picking(field: PhotoField): PhotoField {
  return { ...field, adding: "adding" };
}

/**
 * How picking went. `before` is the photo the item had: a retake offers Undo for it; a photo that
 * couldn't be read leaves the field as it was, Undo included.
 */
export function picked(field: PhotoField, outcome: PhotoAdded, before: string | null): PhotoField {
  if (outcome === "unreadable") return { ...field, adding: "unreadable" };
  return { adding: "added", undoable: before ? { photoId: before, said: "replaced" } : null };
}

/** Remove photo, with Undo for the one it had */
export function removed(photoId: string | null): PhotoField {
  return { adding: "idle", undoable: photoId ? { photoId, said: "removed" } : null };
}

/** Undo was tapped */
export function undone(): PhotoField {
  return PHOTO_FIELD;
}

export type PhotoNote =
  | { kind: "hint"; text: string; choose: string }
  | { kind: "waiting"; text: string }
  | { kind: "unreadable"; text: string; choose: string }
  | { kind: "undo"; text: string; undoLabel: string; choose: string | null };

/**
 * The line under the photo. `waiting`: the item's photo was taken here and hasn't uploaded yet.
 * `choose` is the link to the photo library, where there is one; the text runs into it.
 */
export function noteOf(field: PhotoField, hasPhoto: boolean, waiting: boolean): PhotoNote {
  const choose = hasPhoto ? "choose another" : "choose one from your photos";
  if (field.adding === "unreadable") {
    return { kind: "unreadable", text: "Couldn't read that photo. Take it again, or ", choose };
  }
  const { undoable } = field;
  if (undoable?.said === "removed") {
    return {
      kind: "undo",
      text: "Photo removed. ",
      undoLabel: "Undo removing the photo",
      choose: "choose one from your photos",
    };
  }
  if (undoable?.said === "replaced") {
    const text = waiting
      ? "Saved on this phone. Your household sees it once it uploads. "
      : "New photo saved. ";
    return { kind: "undo", text, undoLabel: "Undo the new photo", choose: null };
  }
  if (waiting) {
    return {
      kind: "waiting",
      text: "Saved on this phone. Your household sees it once it uploads.",
    };
  }
  const text = hasPhoto
    ? "Everyone in your household sees it. Or "
    : "Saves as soon as you take it. Or ";
  return { kind: "hint", text, choose };
}

/** Everything the field says to a screen reader, through one live region that's always there */
export function statusOf(field: PhotoField, waiting: boolean): string {
  if (field.adding === "adding") return "Adding photo…";
  if (field.undoable)
    return field.undoable.said === "removed" ? "Photo removed" : "New photo saved";
  if (field.adding !== "added") return "";
  return waiting ? "Photo saved on this phone" : "Photo added";
}
