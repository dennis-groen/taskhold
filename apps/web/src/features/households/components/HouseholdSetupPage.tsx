import { Link, getRouteApi, type LinkProps } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { CaretRightIcon, HouseLineIcon, KeyIcon, type Icon } from "@/components/icons.ts";
import { firstName } from "@taskhold/core/lib/shared-with.ts";

import { SetupSlab } from "./SetupSlab.tsx";

const routeApi = getRouteApi("/onboarding/");

export function HouseholdSetupPage({ account }: { account: ReactNode }) {
  const { user } = routeApi.useRouteContext();
  return (
    <>
      <SetupSlab title={`Hi ${firstName(user.name)}`} people={[user]} account={account}>
        A household shares its shopping lists, chores and meals. Your to-dos stay yours.
      </SetupSlab>
      <ul className="mt-5 flex flex-col gap-3">
        <li>
          <Choice
            to="/onboarding/join"
            icon={KeyIcon}
            title="Join a household"
            description="Someone you live with is on taskhold already."
          />
        </li>
        <li>
          <Choice
            to="/onboarding/create"
            icon={HouseLineIcon}
            title="Start a new one"
            description="Then invite the people you live with."
          />
        </li>
      </ul>
    </>
  );
}

function Choice({
  to,
  icon: ChoiceIcon,
  title,
  description,
}: {
  to: LinkProps["to"];
  icon: Icon;
  title: string;
  description: string;
}) {
  return (
    <Link
      to={to}
      className="group flex items-center gap-4 rounded-[22px] bg-card p-[18px] shadow-card outline-none transition-[scale,background-color] duration-150 ease-(--ease-out) hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.98] motion-reduce:active:scale-100"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-area-tint text-area-fg">
        <ChoiceIcon aria-hidden className="size-6" weight="bold" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xl leading-tight font-[820] tracking-[-0.02em] [font-stretch:125%]">
          {title}
        </span>
        <span className="mt-1 block text-sm text-pretty text-muted-foreground">{description}</span>
      </span>
      <CaretRightIcon
        aria-hidden
        weight="bold"
        className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-(--ease-out) group-hover:translate-x-0.5"
      />
    </Link>
  );
}
