import { AppError } from "../../lib/errors.ts";

export const todoNotFound = () =>
  new AppError("not_found", "TODO_NOT_FOUND", "This to-do doesn't exist anymore.");

export const todoIdTaken = () =>
  new AppError("conflict", "TODO_ID_TAKEN", "Another to-do already uses this id.");

export const todoDueDateRequired = () =>
  new AppError("bad_request", "DUE_DATE_REQUIRED", "Pick when a repeating to-do is next due.");

export const todoNotAFixedDay = () =>
  new AppError("bad_request", "NOT_A_FIXED_DAY", "Pick a due date on one of the to-do's days.");

export const implausibleToday = () =>
  new AppError(
    "bad_request",
    "INVALID_TODAY",
    "Your device's date looks wrong. Check its date settings and try again.",
  );

export const todoNotRepeating = () =>
  new AppError(
    "bad_request",
    "TODO_NOT_REPEATING",
    "Only repeating to-dos can be skipped. Change its date instead.",
  );

export const notesChanged = () =>
  new AppError(
    "conflict",
    "NOTES_CHANGED",
    "The notes changed since you moved this to-do, so it's still here. Check them and move it again.",
  );

export const nothingToUndo = () =>
  new AppError("conflict", "NOTHING_TO_UNDO", "There's nothing to undo for this to-do.");

export const todoLimitReached = () =>
  new AppError(
    "conflict",
    "TODO_LIMIT_REACHED",
    "That's as many to-dos as you can have. Clear the done ones first.",
  );
