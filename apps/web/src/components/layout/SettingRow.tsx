import { Link, type LinkProps } from "@tanstack/react-router";
import { useId, type ComponentProps, type ReactNode } from "react";

import { CaretRightIcon, type Icon } from "@/components/icons.ts";
import { cn } from "cn";

function Lead({ children, tile = "" }: { children: ReactNode; tile?: string }) {
  return (
    <span
      aria-hidden
      className={cn("grid size-10 shrink-0 place-items-center rounded-[12px]", tile)}
    >
      {children}
    </span>
  );
}

export function SettingRow({
  icon: RowIcon,
  title,
  sub,
  end,
  htmlFor,
  tone,
  className,
}: {
  icon: Icon;
  title: ReactNode;
  sub?: ReactNode;
  end?: ReactNode;
  htmlFor?: string;
  tone?: "muted";
  className?: string;
}) {
  const Words = htmlFor ? "label" : "span";
  return (
    <div className={cn("flex min-h-15 items-center gap-3.5 py-2.5 pr-4 pl-4", className)}>
      <Lead tile={tone === "muted" ? "bg-muted" : "bg-area-tint"}>
        <RowIcon
          className={cn("size-[22px]", tone === "muted" ? "text-muted-foreground" : "text-area-fg")}
        />
      </Lead>
      <Words htmlFor={htmlFor} className="min-w-0 flex-1">
        <span className="block text-base font-[650]">{title}</span>
        {sub && <span className="block text-sm text-pretty text-muted-foreground">{sub}</span>}
      </Words>
      {end}
    </div>
  );
}

type RowTone = "plain" | "accent" | "danger";

const TONE: Record<RowTone, { tile: string; icon: string; title: string }> = {
  plain: { tile: "bg-area-tint", icon: "text-area-fg", title: "" },
  accent: { tile: "bg-area-tint", icon: "text-area-fg", title: "text-area-fg" },
  danger: { tile: "bg-destructive/10", icon: "text-destructive", title: "text-destructive" },
};

const PRESSABLE =
  "relative isolate flex min-h-15 w-full items-center gap-3.5 py-2.5 pr-4 pl-4 text-left outline-none transition-opacity duration-150 before:absolute before:inset-0 before:-z-10 before:rounded-lg before:transition-[background-color] before:duration-150 before:ease-(--ease-out) hover:before:bg-muted/60 focus-visible:before:ring-3 focus-visible:before:ring-ring/80 focus-visible:before:ring-inset active:before:bg-muted disabled:pointer-events-none disabled:opacity-50";

function RowWords({
  icon: RowIcon,
  leading,
  title,
  sub,
  tone,
  titleId,
  subId,
  liveSub = false,
  iconClassName,
}: {
  icon?: Icon;
  leading?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  tone: RowTone;
  titleId: string;
  subId: string;
  liveSub?: boolean;
  iconClassName?: string;
}) {
  return (
    <>
      <Lead tile={leading ? undefined : TONE[tone].tile}>
        {leading ??
          (RowIcon && <RowIcon className={cn("size-[22px]", TONE[tone].icon, iconClassName)} />)}
      </Lead>
      <span className="min-w-0 flex-1">
        <span
          id={titleId}
          className={cn(
            "block text-base font-[650]",
            tone === "danger" ? "break-words" : "truncate",
            TONE[tone].title,
          )}
        >
          {title}
        </span>
        {sub && (
          <span
            id={subId}
            className="block text-sm text-pretty text-muted-foreground"
            aria-live={liveSub ? "polite" : undefined}
          >
            {sub}
          </span>
        )}
      </span>
    </>
  );
}

export function SettingLink({
  to,
  icon,
  leading,
  title,
  sub,
  value,
  tone = "plain",
}: {
  to: LinkProps["to"];
  icon?: Icon;
  leading?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  tone?: Exclude<RowTone, "danger">;
}) {
  const id = useId();
  const described = [value && `${id}-value`, sub && `${id}-sub`].filter(Boolean).join(" ");
  return (
    <Link
      to={to}
      className={PRESSABLE}
      aria-labelledby={`${id}-title`}
      aria-describedby={described || undefined}
    >
      <RowWords
        icon={icon}
        leading={leading}
        title={title}
        sub={sub}
        tone={tone}
        titleId={`${id}-title`}
        subId={`${id}-sub`}
      />
      {value && (
        <span
          id={`${id}-value`}
          className="max-w-[40%] shrink-0 truncate text-[0.9375rem] font-medium text-muted-foreground"
        >
          {value}
        </span>
      )}
      <CaretRightIcon
        aria-hidden
        weight="bold"
        className="-mr-1 size-4 shrink-0 text-muted-foreground"
      />
    </Link>
  );
}

export function SettingButton({
  icon,
  title,
  sub,
  tone = "accent",
  liveSub = false,
  iconClassName,
  chevron = false,
  className,
  ...props
}: Omit<ComponentProps<"button">, "title"> & {
  icon: Icon;
  title: ReactNode;
  sub?: ReactNode;
  tone?: RowTone;
  liveSub?: boolean;
  chevron?: boolean;
  iconClassName?: string;
}) {
  const id = useId();
  return (
    <button
      type="button"
      className={cn(PRESSABLE, className)}
      aria-labelledby={`${id}-title`}
      aria-describedby={sub ? `${id}-sub` : undefined}
      {...props}
    >
      <RowWords
        icon={icon}
        title={title}
        sub={sub}
        tone={tone}
        titleId={`${id}-title`}
        subId={`${id}-sub`}
        liveSub={liveSub}
        iconClassName={iconClassName}
      />
      {chevron && (
        <CaretRightIcon
          aria-hidden
          weight="bold"
          className="-mr-1 size-4 shrink-0 text-muted-foreground"
        />
      )}
    </button>
  );
}
