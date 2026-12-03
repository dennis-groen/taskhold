// First, so Temporal exists before any other module runs. Installs only where the browser has no
// Temporal of its own (Safari, older Chrome and Firefox).
import "temporal-polyfill/global";

import * as Sentry from "@sentry/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { ThemeProvider } from "@/components/ThemeProvider.tsx";
import { initSentry } from "@/instrument.ts";
import { applyTickSide } from "@/lib/tick-side.ts";
import { queryClient, router } from "@/router.tsx";

initSentry();
applyTickSide();

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root, {
  onUncaughtError: Sentry.reactErrorHandler(),
  onCaughtError: Sentry.reactErrorHandler(),
  onRecoverableError: Sentry.reactErrorHandler(),
}).render(
  <StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ThemeProvider>
  </StrictMode>,
);
