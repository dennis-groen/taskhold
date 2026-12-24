import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { ArrowClockwiseIcon, CloudSlashIcon, WarningCircleIcon } from "@/components/icons.ts";
import { Wordmark } from "@/components/Wordmark.tsx";
import { switchForMissingPage } from "@/lib/new-version-worker.ts";

const AUTO_RETRY = Temporal.Duration.from({ seconds: 10 });

/**
 * Why a page can't load. "unreachable": the API couldn't be reached at all, most often because the
 * installed app was opened without a connection. "missing-page": the page's file is gone from the
 * server, because a deploy replaced it.
 */
type Problem = "unreachable" | "missing-page" | "unknown";

/**
 * Shown when a page can't load. Keeps trying again by itself when the API is unreachable, and
 * switches to the new version when that's the one that has the page.
 */
export function RootError({ problem }: { problem: Problem }) {
  // In every first load, and drawn once: compiled memoising would only make it heavier
  "use no memo";
  const router = useRouter();
  const unreachable = problem === "unreachable";
  const [gettingNewVersion, setGettingNewVersion] = useState(problem === "missing-page");

  useEffect(() => {
    if (!gettingNewVersion) return;
    void switchForMissingPage()
      .catch(() => "failed" as const)
      .then((answer) => {
        if (answer !== "switching") setGettingNewVersion(false);
      });
  }, [gettingNewVersion]);

  // Tries again by itself: when the device is back online, when the app is opened again, and
  // every so often while it's on screen
  useEffect(() => {
    const retry = () => {
      if (unreachable && document.visibilityState === "visible") void router.invalidate();
    };
    const timer = setInterval(retry, AUTO_RETRY.total("milliseconds"));
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [router, unreachable]);

  if (gettingNewVersion) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4">
        <output className="text-center text-pretty text-muted-foreground">
          Getting the new version of taskhold…
        </output>
      </main>
    );
  }

  const Icon = unreachable ? CloudSlashIcon : WarningCircleIcon;
  return (
    <div className="flex min-h-dvh flex-col bg-canvas px-4">
      <header className="mx-auto w-full max-w-sm pt-[calc(2rem+env(safe-area-inset-top))]">
        <Wordmark />
      </header>
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
        <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-6" weight="duotone" />
        </span>
        <h1 className="mt-5 text-title">
          {unreachable ? "Can't reach taskhold" : "Something went wrong"}
        </h1>
        <p className="mt-2 text-pretty text-muted-foreground">
          {unreachable
            ? navigator.onLine
              ? "The server isn't answering. Try again in a moment."
              : "You're offline. Your lists will load again as soon as you're connected."
            : "This page couldn't load. Reloading usually fixes it."}
        </p>
        {/* Not the Button component: this page comes with every first load, and would bring all of
            Base UI's button along */}
        <button
          type="button"
          className="mt-6 inline-flex h-12 items-center gap-2 self-start rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground outline-none transition-[scale] duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.97] motion-reduce:active:scale-100 [&_svg]:size-5"
          onClick={() => (unreachable ? void router.invalidate() : window.location.reload())}
        >
          <ArrowClockwiseIcon />
          {unreachable ? "Try again" : "Reload"}
        </button>
      </main>
    </div>
  );
}
