import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { errorReporter } from "@/instrument.ts";

errorReporter.listen();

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

errorReporter.loadWhenIdle();
