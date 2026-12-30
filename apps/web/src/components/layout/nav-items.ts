import type { LinkProps } from "@tanstack/react-router";

import {
  BasketIcon,
  BroomIcon,
  ForkKnifeIcon,
  HouseIcon,
  ListChecksIcon,
  type Icon,
} from "@/components/icons.ts";
import type { ShellArea } from "@/lib/theme.ts";

export type NavItem = {
  to: LinkProps["to"];
  label: string;
  icon: Icon;
  area: ShellArea;
  private?: boolean;
  alsoOn?: string[];
};

export const NAV: NavItem[] = [
  { to: "/lists", label: "Shopping", icon: BasketIcon, area: "shop" },
  { to: "/chores", label: "Chores", icon: BroomIcon, area: "chores" },
  { to: "/meals", label: "Meals", icon: ForkKnifeIcon, area: "meals" },
  { to: "/personal", label: "To-dos", icon: ListChecksIcon, area: "todos", private: true },
  { to: "/household", label: "Household", icon: HouseIcon, area: "home", alsoOn: ["/invite"] },
];
