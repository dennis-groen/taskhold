import { AppError } from "../../lib/errors.ts";

export const listNotFound = () =>
  new AppError("not_found", "LIST_NOT_FOUND", "This list doesn't exist anymore.");

export const listIdTaken = () =>
  new AppError("conflict", "LIST_ID_TAKEN", "Another list already uses this id.");

export const tripIdTaken = () =>
  new AppError("conflict", "TRIP_ID_TAKEN", "Another trip already uses this id.");

export const tripFull = () =>
  new AppError(
    "conflict",
    "TRIP_FULL",
    "This trip has been joined too many times. Start a new one once it's over.",
  );

export const itemNotFound = () =>
  new AppError("not_found", "ITEM_NOT_FOUND", "This item isn't on the list anymore.");

export const itemIdTaken = () =>
  new AppError("conflict", "ITEM_ID_TAKEN", "Another item already uses this id.");

export const listLimitReached = () =>
  new AppError(
    "conflict",
    "LIST_LIMIT_REACHED",
    "That's as many lists as a household can have. Delete one first.",
  );

export const itemLimitReached = () =>
  new AppError(
    "conflict",
    "ITEM_LIMIT_REACHED",
    "This list is full. Clear what's been bought first.",
  );

export const photoNotFound = () =>
  new AppError("not_found", "PHOTO_NOT_FOUND", "This photo isn't kept anymore.");

export const photoIdTaken = () =>
  new AppError("conflict", "PHOTO_ID_TAKEN", "Another photo already uses this id.");

export const photoNotAnImage = () =>
  new AppError(
    "bad_request",
    "PHOTO_NOT_AN_IMAGE",
    "That isn't a photo taskhold can keep. Try a JPEG or WebP.",
  );

export const photoTooLarge = () =>
  new AppError("bad_request", "PHOTO_TOO_LARGE", "That photo is too large to keep.");

export const photoLimitReached = () =>
  new AppError(
    "conflict",
    "PHOTO_LIMIT_REACHED",
    "Your household's photos are full. Remove a photo from an item you've bought, then try again.",
  );

/**
 * The item went (a housemate deleted it, or it was cleared) before its photo arrived. The same code
 * as itemNotFound, so apps handle it the same; only the words say what became of the photo.
 */
export const photoItemGone = () =>
  new AppError(
    "not_found",
    "ITEM_NOT_FOUND",
    "That item was taken off the list, so its photo wasn't saved.",
  );
