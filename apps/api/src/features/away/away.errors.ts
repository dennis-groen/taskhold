import { AppError } from "../../lib/errors.ts";

export const tripNotFound = () =>
  new AppError("not_found", "TRIP_NOT_FOUND", "This time away doesn't exist anymore.");

export const tripIdTaken = () =>
  new AppError("conflict", "TRIP_ID_TAKEN", "Another time away already uses this id.");

export const startsInThePast = () =>
  new AppError("bad_request", "AWAY_STARTS_IN_THE_PAST", "Pick days away from today on.");

export const memberNotInHousehold = () =>
  new AppError(
    "bad_request",
    "AWAY_MEMBER_NOT_IN_HOUSEHOLD",
    "Someone you picked isn't in your household anymore.",
  );

export const awayWithoutYou = () =>
  new AppError("bad_request", "AWAY_WITHOUT_YOU", "You can only set time away you're on.");

export const notOnThisTrip = () =>
  new AppError("forbidden", "NOT_ON_THIS_TRIP", "Only the people who are away can change this.");

export const overlaps = () =>
  new AppError(
    "conflict",
    "AWAY_OVERLAPS",
    "Someone is already away on some of those days. Change that time away instead.",
  );

export const tripLimitReached = () =>
  new AppError(
    "conflict",
    "AWAY_LIMIT_REACHED",
    "That's as many times away as a household can plan. Remove one first.",
  );

export const daysOutOfOrder = () =>
  new AppError(
    "bad_request",
    "AWAY_DAYS_OUT_OF_ORDER",
    "The last day away can't be before the first, and time away lasts a year at most.",
  );

export const implausibleToday = () =>
  new AppError(
    "bad_request",
    "INVALID_TODAY",
    "Your device's date looks wrong. Check its date settings and try again.",
  );

export const alreadyAway = () =>
  new AppError(
    "bad_request",
    "AWAY_ALREADY_STARTED",
    "Days already away can't change. Come home early instead.",
  );
