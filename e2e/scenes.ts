import type { Page } from "@playwright/test";

import { adding } from "./scenes/adding.ts";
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
import { reminderOffer } from "./scenes/reminder-offer.ts";
import { repeatingTodos } from "./scenes/repeating-todos.ts";
import { serverTrouble } from "./scenes/server-trouble.ts";
import { shoppingTogether } from "./scenes/shopping-together.ts";
import { shoppingTrip } from "./scenes/shopping-trip.ts";
import { timeAway } from "./scenes/time-away.ts";
import { today } from "./scenes/today.ts";
import { weekShop } from "./scenes/week-shop.ts";
import { weekStarter } from "./scenes/week-starter.ts";
import { whatsNew } from "./scenes/whats-new.ts";
import { wrongAddress } from "./scenes/wrong-address.ts";

export type SceneContext = {
  firstList: string | null;
  housemate: (does?: "add") => Promise<{ action: string; item: string }>;
  shot: (name: string, options?: { viewport?: boolean }) => Promise<void>;
};

export type Scene = (page: Page, context: SceneContext) => Promise<void>;

export const SCENES: Record<string, Scene> = {
  adding,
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
  "reminder-offer": reminderOffer,
  "repeating-todos": repeatingTodos,
  "server-trouble": serverTrouble,
  "shopping-together": shoppingTogether,
  "shopping-trip": shoppingTrip,
  "time-away": timeAway,
  today,
  "week-shop": weekShop,
  "week-starter": weekStarter,
  "whats-new": whatsNew,
  "wrong-address": wrongAddress,
};

export const LONG_SCENES = [
  "plain-lists",
  "chores",
  "dock-typing",
  "aisle-scroll",
  "housemate-ticks",
];
