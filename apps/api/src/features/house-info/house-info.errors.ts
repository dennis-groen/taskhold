import { AppError } from "../../lib/errors.ts";

export const entryNotFound = () =>
  new AppError("not_found", "ENTRY_NOT_FOUND", "This entry doesn't exist anymore.");

export const entryIdTaken = () =>
  new AppError("conflict", "ENTRY_ID_TAKEN", "Another entry already uses this id.");

export const entryLimitReached = () =>
  new AppError(
    "conflict",
    "ENTRY_LIMIT_REACHED",
    "That's as much house info as a household can keep. Delete an entry first.",
  );
