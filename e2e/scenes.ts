// Scenes for `pnpm screenshots --scene <name>`: each sets up what a path alone can't reach (a trip
// under way, a housemate's change arriving, a sheet open) through the app and the demo's real API,
// and says when to capture. A scene is a file in e2e/scenes, listed in SCENES below by name.
import type { Page } from "@playwright/test";

import { appearance } from "./scenes/appearance.ts";
import { chores } from "./scenes/chores.ts";
import { houseInfo } from "./scenes/house-info.ts";
import { itemPhoto } from "./scenes/item-photo.ts";
import { plainLists } from "./scenes/plain-lists.ts";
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
   * dark named `<scene>-<name>`, or with --tap-targets, a measure of its controls
   */
  shot: (name: string) => Promise<void>;
};

/** Signed in to a fresh demo household on a phone (or desktop with --desktop), on the overview */
export type Scene = (page: Page, context: SceneContext) => Promise<void>;

/** Every scene, by the name --scene takes; `pnpm screenshots --tap-targets` plays them all */
export const SCENES: Record<string, Scene> = {
  appearance,
  chores,
  "house-info": houseInfo,
  "item-photo": itemPhoto,
  "plain-lists": plainLists,
  "shopping-trip": shoppingTrip,
  "time-away": timeAway,
  "week-shop": weekShop,
  "week-starter": weekStarter,
  "whats-new": whatsNew,
  "wrong-address": wrongAddress,
};
