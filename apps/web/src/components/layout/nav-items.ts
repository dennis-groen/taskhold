import type { LinkProps } from "@tanstack/react-router";

import {
  BasketIcon,
  BroomIcon,
  ForkKnifeIcon,
  HouseIcon,
  ListChecksIcon,
  UsersThreeIcon,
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
  yourPicture?: boolean;
};

const TODAY: NavItem = { to: "/today", label: "Today", icon: HouseIcon, area: "today" };
const SHOPPING: NavItem = { to: "/lists", label: "Shopping", icon: BasketIcon, area: "shop" };
const CHORES: NavItem = { to: "/chores", label: "Chores", icon: BroomIcon, area: "chores" };
const MEALS: NavItem = { to: "/meals", label: "Meals", icon: ForkKnifeIcon, area: "meals" };
const TODOS: NavItem = {
  to: "/personal",
  label: "To-dos",
  icon: ListChecksIcon,
  area: "todos",
  private: true,
};
const HOUSEHOLD: NavItem = {
  to: "/household",
  label: "Household",
  icon: UsersThreeIcon,
  area: "home",
  alsoOn: ["/invite"],
  yourPicture: true,
};

export const DOCK_NAV: NavItem[] = [
  { ...TODAY, alsoOn: ["/meals"] },
  SHOPPING,
  CHORES,
  TODOS,
  HOUSEHOLD,
];

export const RAIL_NAV: NavItem[] = [TODAY, SHOPPING, CHORES, MEALS, TODOS, HOUSEHOLD];
