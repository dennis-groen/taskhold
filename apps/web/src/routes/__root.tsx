import { onlineManager, type QueryClient } from "@tanstack/react-query";
import { Outlet, createRootRouteWithContext, redirect, useRouter } from "@tanstack/react-router";
import { Suspense, lazy, useEffect } from "react";

import { RootError } from "@/components/RootError.tsx";
import { NewVersionSwitch } from "@/components/NewVersionSwitch.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { ViewerUnavailableError } from "@/features/auth/auth.api.ts";
import { isHouseholdPath, whereToSend } from "@/features/auth/page-access.ts";
import { onSignedInChange, whoIsSignedIn } from "@/features/auth/viewer-check.ts";
import { loadToasts } from "@/lib/feedback.ts";
import { isMissingPageFile } from "@/lib/new-version.ts";

import "@/styles/globals.css";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: async ({ context, location }) => {
    const path = location.pathname;
    // Household pages open with who was signed in a moment ago, and check in the background
    const { viewer, offline, unconfirmed } = await whoIsSignedIn(context.queryClient, {
      wait: !isHouseholdPath(path),
    });

    const to = whereToSend(viewer, path);
    // Signing in brings people back to the page they asked for
    if (to === "/") throw redirect({ to, search: { redirect: location.href } });
    if (to) throw redirect({ to });

    return { viewer, offline, unconfirmed };
  },
  component: RootLayout,
  pendingComponent: Connecting,
  errorComponent: ({ error }) => (
    <RootError
      problem={
        error instanceof ViewerUnavailableError
          ? "unreachable"
          : isMissingPageFile(error)
            ? "missing-page"
            : "unknown"
      }
    />
  ),
});

/**
 * Before anything is known about the person there's no page shape to show. A quick answer shows
 * plain canvas; after a moment the wait says what it's for.
 */
function Connecting() {
  return (
    <output className="flex min-h-dvh animate-in flex-col items-center justify-center gap-3 bg-canvas text-muted-foreground delay-600 duration-300 fade-in fill-mode-both">
      <Wordmark className="text-foreground" />
      Connecting…
    </output>
  );
}

// Toasts come after the first paint: Sonner isn't in the chunks the first paint waits for
const Toaster = lazy(async () => {
  const [{ Toaster: SonnerToaster }] = await Promise.all([
    import("@/components/ui/sonner"),
    loadToasts(),
  ]);
  return { default: SonnerToaster };
});

// How often to ask again while open from the device and the browser says it's online: the server
// may have been down rather than the connection
const RECHECK = Temporal.Duration.from({ seconds: 30 });

/**
 * While the app is open from the copy on the device, asks again who is signed in once the
 * connection is back, or the app is opened again. Then pages load from the API again, and the
 * copy is dropped if the person was signed out in the meantime.
 */
function useRecheckWhenOnline() {
  const { offline } = Route.useRouteContext();
  const router = useRouter();
  useEffect(() => {
    if (!offline) return undefined;
    const recheck = () => {
      if (onlineManager.isOnline() && document.visibilityState === "visible") {
        void router.invalidate();
      }
    };
    const unsubscribe = onlineManager.subscribe(recheck);
    document.addEventListener("visibilitychange", recheck);
    const timer = setInterval(recheck, RECHECK.total("milliseconds"));
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", recheck);
      clearInterval(timer);
    };
  }, [offline, router]);
}

/** Loads the pages again when a check in the background finds someone else signed in, or none */
function useFollowSignedIn() {
  const router = useRouter();
  useEffect(() => onSignedInChange(() => void router.invalidate()), [router]);
}

function RootLayout() {
  useRecheckWhenOnline();
  useFollowSignedIn();
  return (
    <>
      <Outlet />
      <NewVersionSwitch />
      {/* Brief notices after an action: undo, failed saves, What's new. Not for form errors.
          Shown through lib/feedback.ts, one at a time, as wide as the dock (styles/globals.css). */}
      <Suspense fallback={null}>
        <Toaster
          position="bottom-center"
          visibleToasts={1}
          swipeDirections={["left", "right", "bottom"]}
          offset={{ bottom: "var(--toast-bottom)" }}
          mobileOffset={{ bottom: "var(--toast-bottom)", left: 0, right: 0 }}
        />
      </Suspense>
    </>
  );
}
