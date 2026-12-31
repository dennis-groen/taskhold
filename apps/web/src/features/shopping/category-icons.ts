import {
  BeerBottleIcon,
  BreadIcon,
  CarrotIcon,
  CookieIcon,
  EggIcon,
  FishSimpleIcon,
  HandSoapIcon,
  JarIcon,
  SnowflakeIcon,
  SprayBottleIcon,
  TagIcon,
  type Icon,
} from "@/components/icons.ts";

import type { Category } from "@taskhold/core/features/shopping/categories.ts";

export const CATEGORY_ICONS: Record<Category, Icon> = {
  Produce: CarrotIcon,
  Bakery: BreadIcon,
  "Meat & Fish": FishSimpleIcon,
  "Dairy & Eggs": EggIcon,
  Pantry: JarIcon,
  Frozen: SnowflakeIcon,
  "Snacks & Sweets": CookieIcon,
  Drinks: BeerBottleIcon,
  Household: SprayBottleIcon,
  "Personal care": HandSoapIcon,
  Other: TagIcon,
};
