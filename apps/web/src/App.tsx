// The app, loaded by main.tsx once Temporal is there: the router and everything under it make
// Temporal values as their modules load
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";

import { ThemeProvider } from "@/components/ThemeProvider.tsx";
import { errorReporter } from "@/instrument.ts";
import { applyTickSide } from "@/lib/tick-side.ts";
import { queryClient, router } from "@/router.tsx";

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
