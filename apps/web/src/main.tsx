// The entry chunk: only what has to run before the app, so it stays small. The app itself (App.tsx
// and everything it imports) is a chunk of its own, fetched in parallel through the modulepreload
// links that app-chunks.ts adds to index.html.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { errorReporter } from "@/instrument.ts";

// First, so errors while the app loads are queued and reach Sentry once it arrives
errorReporter.listen();

// Before the app's modules run: many make Temporal values as they load. Browsers with a Temporal of
// their own (Chrome, Firefox) never load the polyfill.
if (!("Temporal" in globalThis)) await import("temporal-polyfill/global");

const { App } = await import("@/App.tsx");

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root, {
  onUncaughtError: errorReporter.reportReactError,
  onCaughtError: errorReporter.reportReactError,
  onRecoverableError: errorReporter.reportReactError,
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Sentry after the first paint, when the browser has a moment
errorReporter.loadWhenIdle();
