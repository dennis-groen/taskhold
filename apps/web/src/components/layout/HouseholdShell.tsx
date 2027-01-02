import { Link, useLocation, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ConnectionRailCard, ConnectionStatus } from "@/components/ConnectionStatus.tsx";
import { LockIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { focusPageTitle } from "@/lib/arrival-focus.ts";
import { pageTitle } from "@/lib/page-title.ts";
import { applyShellArea, type ShellArea } from "@/lib/theme.ts";
import { dockRowShown } from "@taskhold/core/lib/connection-row.ts";
import { useConnectionStatus } from "@taskhold/core/lib/use-connection-status.ts";
import { cn } from "cn";

import { Dock } from "./Dock.tsx";
import { RAIL_NAV, type NavItem } from "./nav-items.ts";

const AREA_ICON: Record<ShellArea, string> = {
  today: "text-(--home-fg)",
  shop: "text-(--shop-fg)",
  chores: "text-(--cho-fg)",
  meals: "text-(--meal-fg)",
  todos: "text-(--todo-fg)",
  home: "text-(--home-fg)",
};

export type RailInfo = {
  counts: Partial<Record<ShellArea, { text: string; alert?: boolean }>>;
  lists: { id: string; name: string; count: number }[];
  viewer: { name: string; image: string | null };
  householdName: string;
};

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
  addLabel?: string;
  badges?: Partial<Record<ShellArea, number>>;
  rail?: RailInfo;
  addButton: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    applyShellArea(area);
  }, [area]);
  useEffect(() => () => applyShellArea(null), []);

  usePageArrival(rail?.lists ?? []);
  const mainRef = useRef<HTMLElement>(null);
  const connection = useConnectionStatus();
  const [waitingOpen, setWaitingOpen] = useState(false);
  const [addFocused, setAddFocused] = useState(false);
  const rowShown = dockRowShown(connection.shown, addFocused);
  const foot = addButton ? PAGE_FOOT : PAGE_FOOT_TABS;

  return (
    <div className="min-h-dvh bg-canvas">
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
        <ul className="-mx-1 mt-5 flex flex-col gap-0.5 overflow-y-auto px-1 py-1">
          {RAIL_NAV.map((item) => (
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
        viewer={rail?.viewer}
        connection={connection}
        rowShown={rowShown}
        onOpenWaiting={() => setWaitingOpen(true)}
        onAddFocused={setAddFocused}
        addFocused={addFocused}
      />
    </div>
  );
}

const PAGE_FOOT: Record<string, string> = {
  true: "pb-[calc(15.375rem+env(safe-area-inset-bottom))]",
  false: "pb-[calc(12.5rem+env(safe-area-inset-bottom))]",
};
const PAGE_FOOT_TABS: Record<string, string> = {
  true: "pb-[calc(11rem+env(safe-area-inset-bottom))]",
  false: "pb-[calc(8.125rem+env(safe-area-inset-bottom))]",
};
function usePageArrival(lists: RailInfo["lists"]) {
  const router = useRouter();
  const title = pageTitle(useLocation({ select: (location) => location.pathname }), lists);
  useEffect(() => {
    document.title = title;
  }, [title]);
  useEffect(
    () => () => {
      document.title = pageTitle("/", []);
    },
    [],
  );
  useEffect(
    () =>
      router.subscribe("onRendered", ({ fromLocation, pathChanged }) => {
        if (fromLocation && pathChanged) focusPageTitle(document);
      }),
    [router],
  );
}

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
