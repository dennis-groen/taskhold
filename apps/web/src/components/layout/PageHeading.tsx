import type { ReactNode } from "react";

export function PageHeading({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header>
      <h1 className="text-title break-words outline-none">{title}</h1>
      {children && (
        <div className="mt-2 text-[0.9375rem] leading-6 text-pretty text-muted-foreground">
          {children}
        </div>
      )}
      {action && <div className="mt-4">{action}</div>}
    </header>
  );
}
