import { Link, useLocation } from "@tanstack/react-router";
import {
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
  type Ref,
} from "react";
import { flushSync } from "react-dom";

import { ConnectionDockRow } from "@/components/ConnectionStatus.tsx";
import { LockIcon, PlusIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { focusAcrossFold, focusAfterRowFolds } from "@/lib/dock-focus.ts";
import { useToastShown } from "@/lib/toasts.ts";
import type { ShellArea } from "@/lib/theme.ts";
import type { useConnectionStatus } from "@taskhold/core/lib/use-connection-status.ts";
import { useKeyboardTakesRoom } from "@/lib/use-keyboard-room.ts";
import { useMediaQuery } from "@/lib/use-media-query.ts";
import { useScrollCollapse } from "@/lib/use-scroll-collapse.ts";
import { cn } from "cn";

import { DOCK_NAV, type NavItem } from "./nav-items.ts";

type Viewer = { name: string; image: string | null };

const SHORT_WINDOW = "(width >= 40rem) and (height < 31.25rem)";

const FADE_HEIGHT: Record<string, string> = {
  "false/false": "h-[calc(9.5rem+env(safe-area-inset-bottom))]",
  "false/true": "h-[calc(12.375rem+env(safe-area-inset-bottom))]",
  "true/false": "h-[calc(5.5rem+env(safe-area-inset-bottom))]",
  "true/true": "h-[calc(8.375rem+env(safe-area-inset-bottom))]",
};

export function Dock({
  addButton,
  addLabel,
  badges,
  viewer,
  connection,
  rowShown,
  onOpenWaiting,
  addFocused,
  onAddFocused,
}: {
  addButton: ReactNode;
  addLabel: string;
  badges: Partial<Record<ShellArea, number>>;
  viewer: Viewer | undefined;
  connection: ReturnType<typeof useConnectionStatus>;
  rowShown: boolean;
  onOpenWaiting: () => void;
  addFocused: boolean;
  onAddFocused: (focused: boolean) => void;
}) {
  const addRef = useRef<HTMLDivElement>(null);
  const [addHeld, setAddHeld] = useState(false);
  const canFold = Boolean(addButton) && !addHeld;
  const [scrolledAway, expand] = useScrollCollapse(canFold);
  const short = useMediaQuery(SHORT_WINDOW);
  const [unfolded, setUnfolded] = useState(false);
  const [makesRoom, askForField] = useRoomForToast();
  const folded = canFold && (short ? !unfolded : scrolledAway || makesRoom);
  const typing = useKeyboardTakesRoom() && addFocused;
  const plusRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const field = addRef.current;
    const plus = plusRef.current;
    const dock = field?.closest<HTMLElement>("[data-bottom-nav]");
    if (!dock || !field || !plus) return;
    focusAcrossFold(dock, field, plus, folded)?.focus({ preventScroll: true });
  }, [folded]);
  const rowRef = useFocusAfterFold(rowShown);

  function add() {
    const input = addRef.current?.querySelector<HTMLInputElement>("input");
    const button = addRef.current?.querySelector("button");
    // https://bugs.webkit.org/show_bug.cgi?id=195884
    flushSync(() => {
      expand();
      setUnfolded(Boolean(input));
      askForField();
    });
    if (input) {
      input.focus({ preventScroll: true });
      return;
    }
    if (!short) button?.focus({ preventScroll: true });
    button?.click();
  }

  return (
    <>
      <div
        aria-hidden
        className={cn(
          "pointer-events-none fixed inset-x-0 bottom-0 z-20 bg-linear-to-t from-canvas from-55% to-canvas/0 transition-[height] duration-240 ease-(--ease-in-out) motion-reduce:transition-none lg:hidden",
          FADE_HEIGHT[`${folded || typing}/${rowShown}`],
        )}
      />
      <div
        data-bottom-nav
        data-folded={folded || undefined}
        data-typing={typing || undefined}
        data-connection={rowShown || undefined}
        className="group/dock fixed inset-x-2 bottom-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.75rem))] z-30 mx-auto max-w-[560px] rounded-[1.75rem] bg-dock p-1.5 shadow-[0_0_0_1px_var(--dock-line),var(--dock-shadow)] backdrop-blur-[22px] backdrop-saturate-[1.6] lg:hidden"
      >
        <div
          ref={rowRef}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-240 ease-(--ease-in-out) motion-reduce:transition-[opacity]",
            rowShown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
          )}
          inert={!rowShown}
        >
          <div className="-mt-1.5 min-h-0 overflow-hidden pt-1.5">
            <ConnectionDockRow status={connection} onOpen={onOpenWaiting} />
          </div>
        </div>
        {addButton && (
          <div
            className={cn(
              "grid transition-[grid-template-rows,opacity] duration-240 ease-(--ease-in-out) motion-reduce:transition-none",
              folded ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
            )}
          >
            <div
              ref={addRef}
              className="-m-1.5 min-h-0 overflow-hidden p-1.5"
              inert={folded}
              onFocus={(event: FocusEvent<HTMLDivElement>) => {
                setAddHeld(event.currentTarget.querySelector("input") !== null);
                onAddFocused(true);
              }}
              onBlur={(event: FocusEvent<HTMLDivElement>) => {
                const wrapper = event.currentTarget;
                if (wrapper.contains(event.relatedTarget)) return;
                onAddFocused(false);
                setUnfolded(false);
                const unsent = [...wrapper.querySelectorAll("input")].some((input) => input.value);
                setAddHeld(unsent);
              }}
            >
              {addButton}
            </div>
          </div>
        )}
        <DockTabs
          badges={badges}
          viewer={viewer}
          hidden={typing}
          folded={folded}
          underField={Boolean(addButton)}
          addLabel={addLabel}
          plusRef={plusRef}
          onAdd={add}
        />
      </div>
    </>
  );
}

function DockTabs({
  badges,
  viewer,
  hidden,
  folded,
  underField,
  addLabel,
  plusRef,
  onAdd,
}: {
  badges: Partial<Record<ShellArea, number>>;
  viewer: Viewer | undefined;
  hidden: boolean;
  folded: boolean;
  underField: boolean;
  addLabel: string;
  plusRef: Ref<HTMLButtonElement>;
  onAdd: () => void;
}) {
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-240 ease-(--ease-in-out) motion-reduce:transition-none",
        hidden ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
      )}
    >
      <nav
        aria-label="Main"
        className="pointer-events-none -m-1.5 min-h-0 overflow-hidden p-1.5"
        inert={hidden}
      >
        <ul
          className={cn(
            "pointer-events-auto grid h-14 transition-[grid-template-columns,margin] duration-240 ease-(--ease-in-out) motion-reduce:transition-none",
            folded
              ? "grid-cols-[repeat(5,minmax(0,1fr))_3.5rem]"
              : "grid-cols-[repeat(5,minmax(0,1fr))_0rem]",
            underField && !folded && "mt-0.5",
          )}
        >
          {DOCK_NAV.map((item) => (
            <li key={item.label} className="flex">
              <NavLink {...item} viewer={viewer} badge={badges[item.area] ?? 0} />
            </li>
          ))}
          <li
            className="-mr-1.5 flex min-w-0 items-center justify-end overflow-hidden pr-1.5"
            inert={!folded}
          >
            <button
              ref={plusRef}
              type="button"
              aria-label={addLabel}
              onClick={onAdd}
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground outline-none transition-[scale,opacity] duration-200 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.92] motion-reduce:transition-none motion-reduce:active:scale-100",
                folded ? "scale-100 opacity-100" : "scale-75 opacity-0",
              )}
            >
              <PlusIcon weight="bold" className="size-[22px]" />
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}

function useRoomForToast(): [makesRoom: boolean, askForField: () => void] {
  const shown = useToastShown();
  const [askedFor, setAskedFor] = useState(false);
  if (askedFor && !shown) setAskedFor(false);
  return [shown && !askedFor, () => setAskedFor(shown)];
}

function useFocusAfterFold(shown: boolean) {
  const rowRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = rowRef.current;
    const dock = row?.closest<HTMLElement>("[data-bottom-nav]");
    if (shown || !dock || !row?.contains(document.activeElement)) return;
    focusAfterRowFolds(dock)?.focus({ preventScroll: true });
  }, [shown]);
  return rowRef;
}

function NavLink({
  to,
  label,
  icon: IconComponent,
  private: isPrivate = false,
  alsoOn = [],
  yourPicture = false,
  viewer,
  badge,
}: NavItem & { viewer: Viewer | undefined; badge: number }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const onRelatedPage = alsoOn.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  return (
    <Link
      to={to}
      aria-current={onRelatedPage ? "page" : undefined}
      aria-label={[label, isPrivate && "only you", badge > 0 && `${badge} overdue`]
        .filter(Boolean)
        .join(", ")}
      className={cn(
        "group/nav flex flex-1 items-center text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/80 aria-[current=page]:text-foreground data-[status=active]:text-foreground",
        "min-h-11 min-w-0 flex-col justify-center gap-[3px] rounded-2xl text-[max(12px,min(0.75rem,3.4vw))]",
      )}
    >
      {({ isActive }) => {
        const lit = isActive || onRelatedPage;
        return (
          <>
            <span
              className={cn(
                "relative flex h-[30px] w-[54px] items-center justify-center rounded-full transition-[background-color,color,scale] duration-200 ease-(--ease-out) group-active/nav:scale-[0.94] motion-reduce:group-active/nav:scale-100",
                lit && "bg-area-tab text-area-tab-on",
              )}
            >
              {yourPicture && viewer ? (
                <UserAvatar
                  name={viewer.name}
                  image={viewer.image}
                  className={cn("size-6", lit && "ring-2 ring-area-tab-on after:hidden")}
                />
              ) : (
                <IconComponent className="size-[23px]" weight={lit ? "fill" : "regular"} />
              )}
              {badge > 0 && (
                <b
                  aria-hidden
                  className="absolute -top-1 right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-destructive px-1 text-[0.6875rem] leading-none font-[800] text-(--destructive-on) ring-2 ring-dock tabular-nums transition-[scale,opacity] duration-200 ease-(--ease-out) starting:scale-50 starting:opacity-0"
                >
                  {badge}
                </b>
              )}
            </span>
            <span
              className={cn(
                "flex items-center gap-[3px] leading-none",
                lit ? "font-[750]" : "font-[650]",
              )}
            >
              {label}
              {isPrivate && (
                <LockIcon
                  aria-hidden
                  weight="bold"
                  className="size-3 max-[24rem]:group-data-folded/dock:hidden [@media(width<19rem)]:hidden"
                />
              )}
            </span>
          </>
        );
      }}
    </Link>
  );
}
