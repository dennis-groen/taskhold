// Shopping together (docs/features.md, "Going shopping"): Noor is out for Groceries in the demo, so
// you can join her, see her out too before she ticks anything, then where she was last seen, with
// and without something new from home, and what finishing does while she's out.
import type { Page } from "@playwright/test";

import type { Scene } from "../scenes.ts";

export const shoppingTogether: Scene = async (page, { firstList, housemate, shot }) => {
  if (!firstList) throw new Error("The demo has no lists");
  const size = page.viewportSize();
  if (!size) throw new Error("The scene needs a page of a set size");
  await page.goto(firstList);
  const join = page.getByRole("button", { name: "Join Noor" });
  await join.waitFor();
  await shot("join");

  await join.click();
  await page.getByText("You're out shopping").waitFor();
  await shot("joined", { viewport: true });

  await housemate();
  const lines = page.getByRole("list", { name: "Out with you" });
  await lines.getByText("just now", { exact: true }).waitFor();
  await shot("last-seen", { viewport: true });

  await housemate("add");
  await page.getByRole("button", { name: "Show the new item" }).waitFor();
  await shot("last-seen-and-new", { viewport: true });

  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(400);
  await shot("scrolled", { viewport: true });
  await page.mouse.wheel(0, -500);

  await page.getByRole("main").getByRole("checkbox", { checked: false }).first().click();
  await page.getByRole("button", { name: /^In cart/ }).click();
  await page.getByText(/Noor's still out/).waitFor();
  await page.getByText(/Noor's still out/).scrollIntoViewIfNeeded();
  await shot("clear-partway");

  await page.getByRole("button", { name: "Leave trip" }).click();
  await join.waitFor();
  await page.goto("/lists");
  await page.getByText("Noor is out shopping").waitFor();
  await shot("overview", { viewport: true });

  // More people out than the demo has, with a name that doesn't fit
  await withMoreOut(page);
  await page.goto(firstList);
  const joinAll = page.getByRole("button", { name: "Join 3 people" });
  await joinAll.waitFor();
  await shot("join-three", { viewport: true });
  await joinAll.click();
  await lines
    .getByText(/Maximiliana/)
    .first()
    .waitFor();
  await shot("last-seen-three", { viewport: true });
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(400);
  await shot("scrolled-three", { viewport: true });
  await page.setViewportSize({ width: 320, height: 700 });
  await shot("scrolled-three-narrow", { viewport: true });
  await page.setViewportSize({ width: 360, height: 780 });
  await shot("scrolled-three-360", { viewport: true });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(400);
  await shot("last-seen-three-narrow", { viewport: true });
  await page.setViewportSize(size);
  await page.unrouteAll({ behavior: "ignoreErrors" });

  // Twice the text size
  await page.goto(firstList);
  await lines.waitFor();
  await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%"));
  await shot("last-seen-large-text", { viewport: true });

  // Leaving with no signal
  await page.goto(firstList);
  await lines.waitFor();
  // In the page, as a request the browser saw fail would be logged as an error
  await page.evaluate(() => {
    const send = window.fetch;
    window.fetch = (input, init) =>
      init?.method === "DELETE"
        ? Promise.reject(new TypeError("Failed to fetch"))
        : send(input, init);
  });
  await page.getByRole("button", { name: "Leave trip" }).click();
  await page.getByText(/you're still on the trip/).waitFor();
  await shot("leave-without-signal", { viewport: true });

  // Noor goes, one way and then the other, while you look
  await page.goto(firstList);
  await lines.waitFor();
  await answerWith(page, (sent) => {
    if (sent.trip) sent.trip.shoppers = sent.trip.shoppers.filter(({ name }) => name !== "Noor");
  });
  await housemate();
  await page.getByText("Noor left the trip").first().waitFor();
  await shot("noor-left", { viewport: true });
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(400);
  await shot("noor-left-scrolled", { viewport: true });
  await page.unrouteAll({ behavior: "ignoreErrors" });

  await page.goto(firstList);
  await lines.waitFor();
  await answerWith(page, (sent) => {
    sent.trip = null;
    sent.items = [];
  });
  await housemate("add");
  await page
    .getByText(/Your trip with Noor is done/)
    .last()
    .waitFor();
  await shot("noor-finished", { viewport: true });
  // An answer still on its way when the page closes would fail the run
  await page.unrouteAll({ behavior: "ignoreErrors" });
};

const LISTS = /\/api\/shopping\/lists/;

type SentTrip = { shoppers: { id: string; name: string; joinedAt: string }[] };
type SentItem = {
  name: string;
  checked: boolean;
  checkedAt: string | null;
  checkedBy: { id: string; name: string } | null;
};
type SentList = { trip?: SentTrip | null; items?: SentItem[] };
/** What the API's shopping requests answer with: a list, lists, or a trip just joined */
type Sent = SentList & { list?: SentList; lists?: SentList[] };

const maximiliana = { id: "maximiliana", name: "Maximiliana-Josephine Bos" };

function isSent(value: unknown): value is Sent {
  return typeof value === "object" && value !== null;
}

function minutesAgo(minutes: number): string {
  return Temporal.Now.instant().subtract({ minutes }).toString();
}

/** Puts two more people on every trip the API sends: one who ticked something, one who didn't */
async function withMoreOut(page: Page) {
  const joinedAt = minutesAgo(20);
  await answerWith(page, ({ trip, items = [] }) => {
    trip?.shoppers.push({ ...maximiliana, joinedAt }, { id: "jo", name: "Jo", joinedAt });
    const item = items.find((each) => !each.checked);
    if (!trip || !item) return;
    // The latest tick, and no aisle knows it, so the line names the item itself
    Object.assign(item, {
      name: "Picture hooks for the hallway",
      checked: true,
      checkedAt: minutesAgo(0),
      checkedBy: maximiliana,
    });
  });
}

/** Changes each list in what the API answers, for what the demo's one housemate can't do */
async function answerWith(page: Page, change: (list: SentList) => void) {
  await page.route(LISTS, async (route) => {
    const response = await route.fetch();
    if (!response.headers()["content-type"]?.includes("json")) return route.fulfill({ response });
    const sent: unknown = await response.json();
    if (!isSent(sent)) return route.fulfill({ response });
    for (const list of [sent, sent.list, ...(sent.lists ?? [])]) if (list) change(list);
    return route.fulfill({ response, json: sent });
  });
}
