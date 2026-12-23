import type { Viewer } from "./auth.api.ts";

// Every page requires a signed-in user unless it's listed here
const PUBLIC_PATHS = new Set(["/"]);

/** An invite link. Everyone signed in may open one: for people in a household it says what it's for */
const isInvitePath = (path: string) => path.startsWith("/join/");

// Where signed-in users without a household are allowed to be
function isSetupPath(path: string) {
  return path === "/onboarding" || path.startsWith("/onboarding/") || isInvitePath(path);
}

/**
 * Where to send someone who may not open `path`: signed-out visitors to sign-in, people without
 * a household to onboarding, and people with one away from onboarding. Null when they may stay.
 */
export function whereToSend(viewer: Viewer, path: string): "/" | "/onboarding" | "/lists" | null {
  if (!viewer.user) return PUBLIC_PATHS.has(path) ? null : "/";
  if (!viewer.household) return PUBLIC_PATHS.has(path) || isSetupPath(path) ? null : "/onboarding";
  return isSetupPath(path) && !isInvitePath(path) ? "/lists" : null;
}

/**
 * Pages for people in a household: everything but sign-in, onboarding and invite links. These
 * open with who was signed in a moment ago, and check again in the background
 * (`viewer-check.ts`).
 */
export function isHouseholdPath(path: string): boolean {
  return !PUBLIC_PATHS.has(path) && !isSetupPath(path);
}
