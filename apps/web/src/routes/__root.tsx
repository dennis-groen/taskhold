import { onlineManager, type QueryClient } from "@tanstack/react-query";
import { Outlet, createRootRouteWithContext, redirect, useRouter } from "@tanstack/react-router";
import { Suspense, lazy, useEffect } from "react";

import { RootError } from "@/components/RootError.tsx";
import { NewVersionSwitch } from "@/components/NewVersionSwitch.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { ViewerUnavailableError } from "@taskhold/core/features/auth/auth.api.ts";
import { isHouseholdPath, whereToSend } from "@/features/auth/page-access.ts";
import { onSignedInChange, whoIsSignedIn } from "@taskhold/core/features/auth/viewer-check.ts";
import { loadToasts } from "@/lib/toasts.ts";
import { isMissingPageFile } from "@/lib/new-version.ts";

import "@/styles/globals.css";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: async ({ context, location }) => {
    const path = location.pathname;
    const { viewer, offline, unconfirmed } = await whoIsSignedIn(context.queryClient, {
      wait: !isHouseholdPath(path),
    });

    const to = whereToSend(viewer, path);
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

function Connecting() {
  return (
    <output className="flex min-h-dvh animate-in flex-col items-center justify-center gap-3 bg-canvas text-muted-foreground delay-600 duration-300 fade-in fill-mode-both">
      <Wordmark className="text-foreground" />
      Connecting…
    </output>
  );
}

const Toaster = lazy(async () => {
  const [{ Toaster: SonnerToaster }] = await Promise.all([
    import("@/components/ui/sonner"),
    loadToasts(),
  ]);
  return { default: SonnerToaster };
});

const RECHECK = Temporal.Duration.from({ seconds: 30 });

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
