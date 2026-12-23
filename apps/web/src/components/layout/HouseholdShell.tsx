import { Link, useLocation, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ConnectionRailCard, ConnectionStatus } from "@/components/ConnectionStatus.tsx";
import { LockIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { focusPageTitle } from "@/lib/arrival-focus.ts";
import { pageTitle } from "@/lib/page-title.ts";
import { applyShellArea, type ShellArea } from "@/lib/theme.ts";
import { dockRowShown } from "@/lib/connection-row.ts";
import { useConnectionStatus } from "@/lib/use-connection-status.ts";
import { cn } from "cn";

import { Dock } from "./Dock.tsx";
import { NAV, type NavItem } from "./nav-items.ts";

/** The section's own colour, for its icon in the sidebar */
const AREA_ICON: Record<ShellArea, string> = {
  shop: "text-(--shop-fg)",
  chores: "text-(--cho-fg)",
  meals: "text-(--meal-fg)",
  todos: "text-(--todo-fg)",
  home: "text-(--home-fg)",
};

/** What the sidebar says beside each section, and the shopping lists under Shopping */
export type RailInfo = {
  counts: Partial<Record<ShellArea, { text: string; alert?: boolean }>>;
  lists: { id: string; name: string; count: number }[];
  viewer: { name: string; image: string | null };
  householdName: string;
};

/**
 * Frame for people in a household. On phones, one dock under the thumb: the add field for the
 * section you're in, over five tabs. On wide screens a sidebar holds both. The section colours the
 * whole app while you're in it (styles/globals.css, data-area), status bar included.
 *
 * Scrolling down folds the phone dock's add field into a + beside the tabs, so more of the page
 * shows; scrolling back up, reaching either end, or tapping + brings it back. In a short window
 * (`short:` in styles/globals.css) it stays folded until tapped. It never folds while the add field
 * has focus or holds text not added yet. While you type in it with the phone's keyboard up, the
 * tabs make room instead.
 *
 * While offline, a row above the add field says so and counts the changes waiting
 * (ConnectionStatus.tsx); on wide screens it's a card at the foot of the sidebar. It's part of the
 * dock, never over the page, and the page's foot, the fade and toasts make room for it. It folds
 * away while the add field is in use, to leave room above the keyboard.
 */
export function HouseholdShell({
  area,
  addButton,
  addLabel = "Add",
  badges = {},
  rail,
  banner,
  children,
}: {
  area: ShellArea;
  /** What the + says that the add field folds into: what the field adds ("Add a chore") */
  addLabel?: string;
  /** A red count on a tab, like overdue chores. Zero shows nothing. */
  badges?: Partial<Record<ShellArea, number>>;
  /** Counts, lists and who's signed in, for the sidebar on wide screens */
  rail?: RailInfo;
  /** The add field for this section, rendered once and placed by the shell. Household has none. */
  addButton: ReactNode;
  /** A notice above every page, like the demo's */
  banner?: ReactNode;
  children: ReactNode;
}) {
  // The theme provider re-reads the status bar colour itself when the theme changes
  useEffect(() => {
    applyShellArea(area);
  }, [area]);
  // Leaving the household (sign-out, onboarding) goes back to the plain canvas
  useEffect(() => () => applyShellArea(null), []);

  usePageArrival(rail?.lists ?? []);
  const mainRef = useRef<HTMLElement>(null);
  const connection = useConnectionStatus();
  const [waitingOpen, setWaitingOpen] = useState(false);
  // Folded away while the add field is in use, for room above the keyboard
  const [addFocused, setAddFocused] = useState(false);
  const rowShown = dockRowShown(connection.shown, addFocused);
  const foot = addButton ? PAGE_FOOT : PAGE_FOOT_TABS;

  return (
    <div className="min-h-dvh bg-canvas">
      {/* The first Tab: past the sidebar's links. Focus moves by hand, as the router would take
          "#main" for a page of its own. */}
      <a
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus({ preventScroll: true });
        }}
        className="fixed top-3 left-3 z-50 flex h-11 -translate-y-20 items-center rounded-xl bg-primary px-4 text-[0.9375rem] font-[650] text-primary-foreground outline-none focus-visible:translate-y-0 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
      >
        Skip to content
      </a>
      <ConnectionStatus status={connection} open={waitingOpen} onOpenChange={setWaitingOpen} />
      <nav
        aria-label="Main"
        data-rail
        className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar px-3 pt-7 pb-5 lg:flex"
      >
        <Wordmark className="px-3" />
        {/* Padded so the scroller doesn't clip focus rings: sideways into the rail's padding, above out of mt */}
        <ul className="-mx-1 mt-5 flex flex-col gap-0.5 overflow-y-auto px-1 py-1">
          {NAV.map((item) => (
            <li key={item.label}>
              <RailLink {...item} count={rail?.counts[item.area]} />
              {item.area === "shop" && rail && rail.lists.length > 0 && (
                <ul className="mb-1 flex flex-col gap-0.5">
                  {rail.lists.map((list) => (
                    <li key={list.id}>
                      <Link
                        to="/lists/$listId"
                        params={{ listId: list.id }}
                        className="flex min-h-10 items-center gap-3 rounded-xl pr-3 pl-11 text-[0.9375rem] font-[550] text-muted-foreground outline-none hover:bg-muted/70 focus-visible:ring-3 focus-visible:ring-ring/80 data-[status=active]:bg-area-tint data-[status=active]:font-[700] data-[status=active]:text-foreground"
                      >
                        <span className="min-w-0 flex-1 truncate">{list.name}</span>
                        <span className="text-[0.8125rem] tabular-nums">{list.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-auto pt-4">
          <ConnectionRailCard status={connection} onOpen={() => setWaitingOpen(true)} />
          <RailViewer rail={rail} />
        </div>
      </nav>

      <div className="lg:pl-64">
        <div className="mx-auto max-w-(--page-max) px-4 sm:px-6 sm:pt-[calc(1rem+env(safe-area-inset-top))] lg:px-8 lg:pt-8">
          {/* Outside main, so a screen reader starts a page at its title */}
          {banner}
          <main
            id="main"
            ref={mainRef}
            tabIndex={-1}
            className={cn(
              "outline-none",
              foot[String(rowShown)],
              addButton ? "lg:pb-40" : "lg:pb-12",
            )}
          >
            {children}
          </main>
        </div>
      </div>

      {/* On wide screens the add field sits at the foot of the page column, over a fade */}
      {addButton && (
        <div
          data-add-bar
          className="pointer-events-none fixed right-0 bottom-0 left-64 z-20 hidden bg-linear-to-t from-canvas from-50% to-canvas/0 pt-10 pb-5 lg:block"
        >
          <div className="pointer-events-auto mx-auto max-w-[680px] px-8">
            <div className="rounded-[1.75rem] bg-dock p-1.5 shadow-[0_0_0_1px_var(--dock-line),var(--dock-shadow)] backdrop-blur-[22px]">
              {addButton}
            </div>
          </div>
        </div>
      )}

      <Dock
        addButton={addButton}
        addLabel={addLabel}
        badges={badges}
        connection={connection}
        rowShown={rowShown}
        onOpenWaiting={() => setWaitingOpen(true)}
        onAddFocused={setAddFocused}
        addFocused={addFocused}
      />
    </div>
  );
}

// The connection row adds its 2.5rem and its 0.375rem gap to the dock: the page's foot and the fade
// over the rows grow with it (toasts in styles/globals.css)
const PAGE_FOOT: Record<string, string> = {
  true: "pb-[calc(15.375rem+env(safe-area-inset-bottom))]",
  false: "pb-[calc(12.5rem+env(safe-area-inset-bottom))]",
};
// Without an add field the dock is only its tabs
const PAGE_FOOT_TABS: Record<string, string> = {
  true: "pb-[calc(11rem+env(safe-area-inset-bottom))]",
  false: "pb-[calc(8.125rem+env(safe-area-inset-bottom))]",
};
/** Names the browser's tab after the page, and takes a screen reader to its title on arriving */
function usePageArrival(lists: RailInfo["lists"]) {
  const router = useRouter();
  const title = pageTitle(useLocation({ select: (location) => location.pathname }), lists);
  useEffect(() => {
    document.title = title;
  }, [title]);
  // Leaving the household (sign-out, onboarding)
  useEffect(
    () => () => {
      document.title = pageTitle("/", []);
    },
    [],
  );
  useEffect(
    () =>
      router.subscribe("onRendered", ({ fromLocation, pathChanged }) => {
        // Not on the first page: there the browser starts reading, and Tab, from the top
        if (fromLocation && pathChanged) focusPageTitle(document);
      }),
    [router],
  );
}

/** Who's signed in and their household, at the foot of the sidebar: opens Account */
function RailViewer({ rail }: { rail: RailInfo | undefined }) {
  if (!rail) return null;
  return (
    <Link
      to="/household/account"
      aria-label={`${rail.viewer.name}, ${rail.householdName}: your account`}
      className="flex min-h-13 items-center gap-3 rounded-xl px-3 outline-none hover:bg-muted/70 focus-visible:ring-3 focus-visible:ring-ring/80 data-[status=active]:bg-area-tint"
    >
      <UserAvatar name={rail.viewer.name} image={rail.viewer.image} size="sm" />
      <span className="min-w-0 text-sm leading-tight">
        <b className="block truncate font-[700]">{rail.viewer.name}</b>
        <span className="block truncate text-muted-foreground">{rail.householdName}</span>
      </span>
    </Link>
  );
}

/**
 * A sidebar row: the tab's icon in the area's colour, its name, and what's waiting there. The page
 * you're on is tinted in its colour, its icon filled, as in the dock.
 */
function RailLink({
  to,
  label,
  icon: IconComponent,
  area,
  private: isPrivate = false,
  alsoOn = [],
  count,
}: NavItem & { count?: { text: string; alert?: boolean } }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const onRelatedPage = alsoOn.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  return (
    <Link
      to={to}
      // Lit on the overview only; an open list lights its own row below
      activeOptions={{ exact: area === "shop" }}
      aria-current={onRelatedPage ? "page" : undefined}
      aria-label={[label, isPrivate && "only you", count?.text].filter(Boolean).join(", ")}
      className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-[650] text-foreground outline-none hover:bg-muted/70 focus-visible:ring-3 focus-visible:ring-ring/80 aria-[current=page]:bg-area-tint aria-[current=page]:text-area-fg data-[status=active]:bg-area-tint data-[status=active]:text-area-fg"
    >
      {({ isActive }) => (
        <>
          <IconComponent
            aria-hidden
            weight={isActive || onRelatedPage ? "fill" : "regular"}
            className={cn("size-5 shrink-0", AREA_ICON[area])}
          />
          <span className="flex min-w-0 flex-1 items-center gap-1">
            {label}
            {isPrivate && <LockIcon aria-hidden weight="bold" className="size-3" />}
          </span>
          {count && (
            <span
              aria-hidden
              className={cn(
                "text-[0.8125rem] font-[600] tabular-nums",
                count.alert ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {count.text}
            </span>
          )}
        </>
      )}
    </Link>
  );
}
