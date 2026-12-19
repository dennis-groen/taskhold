import { describe, expect, it } from "vitest";

import {
  PHOTO_FIELD,
  noteOf,
  picked,
  picking,
  removed,
  statusOf,
  undone,
} from "./item-photo-field.ts";

describe("the edit sheet's Photo field", () => {
  it("says it's adding, then that the first photo went on, with no Undo", () => {
    const adding = picking(PHOTO_FIELD);
    expect(statusOf(adding, false)).toBe("Adding photo…");

    const added = picked(adding, "added", null);
    expect(added.undoable).toBeNull();
    expect(statusOf(added, false)).toBe("Photo added");
    expect(statusOf(added, true)).toBe("Photo saved on this phone");
    expect(noteOf(added, true, false)).toEqual({
      kind: "hint",
      text: "Everyone in your household sees it. Or ",
      choose: "choose another",
    });
  });

  it("offers Undo for the photo a retake replaced, and says when the new one hasn't uploaded", () => {
    const retaken = picked(picking(PHOTO_FIELD), "added", "old");
    expect(retaken.undoable).toEqual({ photoId: "old", said: "replaced" });
    expect(statusOf(retaken, true)).toBe("New photo saved");
    expect(noteOf(retaken, true, false)).toMatchObject({
      kind: "undo",
      text: "New photo saved. ",
      undoLabel: "Undo the new photo",
    });
    expect(noteOf(retaken, true, true)).toMatchObject({
      text: "Saved on this phone. Your household sees it once it uploads. ",
    });
  });

  it("offers Undo after Remove photo, keeping the way to the photo library, and clears it on Undo", () => {
    const gone = removed("cover");
    expect(statusOf(gone, false)).toBe("Photo removed");
    expect(noteOf(gone, false, false)).toEqual({
      kind: "undo",
      text: "Photo removed. ",
      undoLabel: "Undo removing the photo",
      choose: "choose one from your photos",
    });
    expect(undone()).toEqual(PHOTO_FIELD);
  });

  it("keeps the Undo it offered when a photo after it can't be read", () => {
    const unreadable = picked(picking(removed("cover")), "unreadable", null);
    expect(unreadable.undoable).toEqual({ photoId: "cover", said: "removed" });
    expect(noteOf(unreadable, false, false)).toMatchObject({ kind: "unreadable" });
  });

  it("says a photo taken here is waiting to upload, and offers the library otherwise", () => {
    expect(noteOf(PHOTO_FIELD, true, true)).toEqual({
      kind: "waiting",
      text: "Saved on this phone. Your household sees it once it uploads.",
    });
    expect(noteOf(PHOTO_FIELD, false, false)).toEqual({
      kind: "hint",
      text: "Saves as soon as you take it. Or ",
      choose: "choose one from your photos",
    });
  });
});
