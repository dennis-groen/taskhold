import { useLayoutEffect, type ReactNode } from "react";

import { applyShellArea } from "@/lib/theme.ts";

/**
 * Page frame for signed-in people outside a household (setting one up, an invite link), in
 * Household's yolk. Each page opens with a SetupSlab.
 */
export function AppShell({ children }: { children: ReactNode }) {
  // Before the first paint, or the slab would flash in Shopping's green
  useLayoutEffect(() => {
    applyShellArea("home");
    return () => applyShellArea(null);
  }, []);
  return (
    <div className="min-h-dvh bg-canvas">
      <main className="mx-auto max-w-md px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-0">
        {children}
      </main>
    </div>
  );
}
