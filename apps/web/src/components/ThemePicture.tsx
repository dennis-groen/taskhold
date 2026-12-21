import type { Theme, ThemeChoice } from "@/lib/theme.ts";
import { cn } from "cn";

/** The app's screen, small, in a theme whatever the theme on screen; Auto is half of each */
export function ThemePicture({ choice }: { choice: ThemeChoice }) {
  if (choice !== "system") return <SmallScreen theme={choice} />;
  return (
    <span className="relative block">
      <SmallScreen theme="light" />
      <span className="absolute inset-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]">
        <SmallScreen theme="dark" />
      </span>
    </span>
  );
}

/** An open shopping list: the slab, a card with three things on it (one ticked), and the dock */
function SmallScreen({ theme }: { theme: Theme }) {
  return (
    <span className={cn(theme, "flex h-32 flex-col bg-canvas")}>
      <span className="flex h-7 shrink-0 items-center rounded-b-[9px] bg-(--shop-slab) px-2.5">
        <span className="h-[5px] w-8 rounded-full bg-(--shop-on)" />
      </span>
      <span className="mx-2 mt-2 flex flex-col divide-y divide-border rounded-[8px] bg-card px-2 ring-1 ring-border">
        <SmallRow width="w-1/2" />
        <SmallRow width="w-2/3" />
        <SmallRow width="w-2/5" ticked />
      </span>
      <span className="mx-2 mt-auto mb-2 flex h-4 items-center justify-around rounded-full bg-card ring-1 ring-border">
        <span className="h-2 w-3.5 rounded-full bg-(--shop-tab)" />
        <span className="size-1.5 rounded-full bg-line-strong" />
        <span className="size-1.5 rounded-full bg-line-strong" />
      </span>
    </span>
  );
}

function SmallRow({ width, ticked = false }: { width: string; ticked?: boolean }) {
  return (
    <span className="flex h-[1.125rem] items-center justify-between">
      <span
        className={cn(
          "h-1 rounded-full bg-foreground",
          width,
          ticked ? "opacity-30" : "opacity-75",
        )}
      />
      <span
        className={cn(
          "size-2 rounded-full",
          ticked ? "bg-(--shop-tab)" : "border border-line-strong",
        )}
      />
    </span>
  );
}
