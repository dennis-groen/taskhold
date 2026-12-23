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
  /** The shell section this tab opens, whose colour its pill takes when it's the page you're on */
  area: ShellArea;
  /** Private: a small lock beside the label, as only you see what's there */
  private?: boolean;
  /** Other pages that belong to this tab, so it stays lit there */
  alsoOn?: string[];
};

/** The five areas, in the dock and in the sidebar */
export const NAV: NavItem[] = [
  { to: "/lists", label: "Shopping", icon: BasketIcon, area: "shop" },
  { to: "/chores", label: "Chores", icon: BroomIcon, area: "chores" },
  { to: "/meals", label: "Meals", icon: ForkKnifeIcon, area: "meals" },
  { to: "/personal", label: "To-dos", icon: ListChecksIcon, area: "todos", private: true },
  { to: "/household", label: "Household", icon: HouseIcon, area: "home", alsoOn: ["/invite"] },
];
