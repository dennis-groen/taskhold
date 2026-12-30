import { useLayoutEffect, type ReactNode } from "react";

import { applyShellArea } from "@/lib/theme.ts";

export function AppShell({ children }: { children: ReactNode }) {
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
