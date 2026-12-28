// Scenes for `pnpm screenshots --scene <name>`: each sets up what a path alone can't reach (a trip
// under way, a housemate's change arriving, a sheet open) through the app and the demo's real API,
// and says when to capture. A scene is a file in e2e/scenes, listed in SCENES below by name.
import type { Page } from "@playwright/test";

import { aisleScroll } from "./scenes/aisle-scroll.ts";
import { appearance } from "./scenes/appearance.ts";
import { chores } from "./scenes/chores.ts";
import { houseInfo } from "./scenes/house-info.ts";
import { dockTyping } from "./scenes/dock-typing.ts";
import { housemateTicks } from "./scenes/housemate-ticks.ts";
import { itemPhoto } from "./scenes/item-photo.ts";
import { listStartAndEnd } from "./scenes/list-start-and-end.ts";
import { longList } from "./scenes/long-list.ts";
import { plainLists } from "./scenes/plain-lists.ts";
import { repeatingTodos } from "./scenes/repeating-todos.ts";
import { shoppingTogether } from "./scenes/shopping-together.ts";
import { shoppingTrip } from "./scenes/shopping-trip.ts";
import { timeAway } from "./scenes/time-away.ts";
import { weekShop } from "./scenes/week-shop.ts";
import { weekStarter } from "./scenes/week-starter.ts";
import { whatsNew } from "./scenes/whats-new.ts";
import { wrongAddress } from "./scenes/wrong-address.ts";

export type SceneContext = {
  /** The first list's path in the demo household, as the overview orders lists */
  firstList: string | null;
  /**
   * Has a demo housemate (Noor) do something on the shopping list, as the demo banner's button
   * does: tick something off, or with "add", add something to the list you're out shopping for
   */
  housemate: (does?: "add") => Promise<{ action: string; item: string }>;
  /**
   * Captures the page as it is now, without moving or reloading it: a screenshot in light and
   * dark named `<scene>-<name>`, or with --tap-targets, a measure of its controls.
   * With `viewport`, only what a phone shows at its own height, where sticky labels stay put
   */
  shot: (name: string, options?: { viewport?: boolean }) => Promise<void>;
};

/** Signed in to a fresh demo household on a phone (or desktop with --desktop), on the overview */
export type Scene = (page: Page, context: SceneContext) => Promise<void>;

/** Every scene, by the name --scene takes; `pnpm screenshots --tap-targets` plays them all */
export const SCENES: Record<string, Scene> = {
  "aisle-scroll": aisleScroll,
  appearance,
  chores,
  "house-info": houseInfo,
  "dock-typing": dockTyping,
  "housemate-ticks": housemateTicks,
  "item-photo": itemPhoto,
  "list-start-and-end": listStartAndEnd,
  "long-list": longList,
  "plain-lists": plainLists,
  "repeating-todos": repeatingTodos,
  "shopping-together": shoppingTogether,
  "shopping-trip": shoppingTrip,
  "time-away": timeAway,
  "week-shop": weekShop,
  "week-starter": weekStarter,
  "whats-new": whatsNew,
  "wrong-address": wrongAddress,
};

/** The scenes that take longest, which --tap-targets starts first so it doesn't end waiting on one */
export const LONG_SCENES = [
  "plain-lists",
  "chores",
  "dock-typing",
  "aisle-scroll",
  "housemate-ticks",
];
