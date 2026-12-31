import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { installPlatform } from "@taskhold/core/lib/platform.ts";

import { ThemeProvider } from "@/components/ThemeProvider.tsx";
import { errorReporter } from "@/instrument.ts";
import { browserPlatform } from "@/lib/browser-platform.ts";
import { followOfflineCache } from "@/lib/follow-offline-cache.ts";
import { applyTickSide } from "@/lib/tick-side.ts";
import { queryClient, router } from "@/router.tsx";

installPlatform(browserPlatform);
followOfflineCache();
applyTickSide();
errorReporter.traceRouter(router);

export function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
