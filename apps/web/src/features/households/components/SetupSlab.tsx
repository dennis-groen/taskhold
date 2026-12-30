import type { ComponentProps, ReactNode } from "react";

import { BackLink } from "@/components/BackLink.tsx";
import { SlabTitle } from "@/components/layout/SlabTitle.tsx";

import { StreetScene } from "./StreetScene.tsx";

export function SetupSlab({
  title,
  children,
  people,
  back,
  account,
}: {
  title: string;
  children: ReactNode;
  people: ComponentProps<typeof StreetScene>["people"];
  back?: ComponentProps<typeof BackLink>["to"];
  account?: ReactNode;
}) {
  return (
    <header className="relative -mx-4 overflow-clip rounded-b-[28px] bg-area pt-[env(safe-area-inset-top)] text-area-on sm:mx-0 sm:mt-8 sm:rounded-[28px]">
      <div className="flex h-[3.25rem] items-center justify-between px-2">
        {back ? (
          <BackLink to={back} onSlab />
        ) : (
          <span className="font-wide pl-3 text-lg font-[820]">taskhold</span>
        )}
        {account}
      </div>
      <div className="px-5 pt-1">
        <SlabTitle title={title} />
      </div>
      <p className="px-5 pt-2 pb-3 text-[0.9375rem] font-medium text-pretty">{children}</p>
      <StreetScene people={people} />
    </header>
  );
}
