import type { ReactNode } from "react";

import { BackLink } from "@/components/BackLink.tsx";

import { CompactHeader } from "./AreaHeader.tsx";

export function SettingsPage({
  title,
  right,
  children,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <CompactHeader
        back={<BackLink to="/household" label="Household" onSlab />}
        title={title}
        right={right}
      />
      <div data-wide-page className="max-w-[38.5rem] pt-2">
        {children}
      </div>
    </>
  );
}

export function GroupNote({ children }: { children: ReactNode }) {
  return <p className="px-1 pt-2 text-[0.8125rem] text-pretty text-muted-foreground">{children}</p>;
}
