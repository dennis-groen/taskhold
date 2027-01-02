import type { Viewer } from "@taskhold/core/features/auth/auth.api.ts";

const PUBLIC_PATHS = new Set(["/"]);

const isInvitePath = (path: string) => path.startsWith("/join/");

function isSetupPath(path: string) {
  return path === "/onboarding" || path.startsWith("/onboarding/") || isInvitePath(path);
}

export function whereToSend(viewer: Viewer, path: string): "/" | "/onboarding" | "/today" | null {
  if (!viewer.user) return PUBLIC_PATHS.has(path) ? null : "/";
  if (!viewer.household) return PUBLIC_PATHS.has(path) || isSetupPath(path) ? null : "/onboarding";
  return isSetupPath(path) && !isInvitePath(path) ? "/today" : null;
}

export function isHouseholdPath(path: string): boolean {
  return !PUBLIC_PATHS.has(path) && !isSetupPath(path);
}
