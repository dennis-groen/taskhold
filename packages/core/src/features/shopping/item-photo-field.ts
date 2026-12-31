import type { PhotoAdded } from "./shopping-commands.ts";

export type Undoable = { photoId: string; said: "removed" | "replaced" };

export type PhotoField = {
  adding: "idle" | "adding" | "added" | "unreadable";
  undoable: Undoable | null;
};

export const PHOTO_FIELD: PhotoField = { adding: "idle", undoable: null };

export function picking(field: PhotoField): PhotoField {
  return { ...field, adding: "adding" };
}

export function picked(field: PhotoField, outcome: PhotoAdded, before: string | null): PhotoField {
  if (outcome === "unreadable") return { ...field, adding: "unreadable" };
  return { adding: "added", undoable: before ? { photoId: before, said: "replaced" } : null };
}

export function removed(photoId: string | null): PhotoField {
  return { adding: "idle", undoable: photoId ? { photoId, said: "removed" } : null };
}

export function undone(): PhotoField {
  return PHOTO_FIELD;
}

export type PhotoNote =
  | { kind: "hint"; text: string; choose: string }
  | { kind: "waiting"; text: string }
  | { kind: "unreadable"; text: string; choose: string }
  | { kind: "undo"; text: string; undoLabel: string; choose: string | null };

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

export function statusOf(field: PhotoField, waiting: boolean): string {
  if (field.adding === "adding") return "Adding photo…";
  if (field.undoable)
    return field.undoable.said === "removed" ? "Photo removed" : "New photo saved";
  if (field.adding !== "added") return "";
  return waiting ? "Photo saved on this phone" : "Photo added";
}
