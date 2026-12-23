import { beforeEach, describe, expect, it, vi } from "vitest";

import { byMonth, type WhatsNewEntry } from "./whats-new.ts";
import {
  markWhatsNewRead,
  takeWhatsNew,
  unreadWhatsNew,
  whatsNewOnStart,
  whatsNewToastText,
} from "./whats-new-seen.ts";

// Newest first, as the list is written
const setDays: WhatsNewEntry = {
  id: "set-days",
  date: "2026-11-20",
  title: "Chores can repeat on set days",
  body: "Pick the weekdays a chore comes back on.",
};
const houseInfo: WhatsNewEntry = {
  id: "house-info",
  date: "2026-11-28",
  title: "House info",
  body: "Wi-Fi, codes and contacts in one place.",
};
const entries = [houseInfo, setDays];

describe("What's new when the app starts", () => {
  it("shows nothing on a device that never saved anything, and starts it up to date", () => {
    expect(whatsNewOnStart(null, entries)).toEqual({ unseen: [], seen: "house-info" });
  });

  it("shows the entries newer than the one it saw last", () => {
    expect(whatsNewOnStart("set-days", entries)).toEqual({
      unseen: [houseInfo],
      seen: "house-info",
    });
    expect(whatsNewOnStart("house-info", entries)).toEqual({ unseen: [], seen: "house-info" });
  });

  it("shows every entry to a device that saw the list while it was empty", () => {
    expect(whatsNewOnStart("", entries)).toEqual({ unseen: entries, seen: "house-info" });
  });

  it("shows nothing when it saw an entry this version doesn't have", () => {
    expect(whatsNewOnStart("taken-out", entries)).toEqual({ unseen: [], seen: "house-info" });
  });
});

describe("the toast after a switch", () => {
  it("names the one new thing and leads to the page", () => {
    expect(whatsNewToastText([houseInfo], true)).toEqual({
      message: "New in taskhold",
      detail: "House info",
      opensPage: true,
    });
  });

  it("only says so offline, as the page isn't kept until it's been opened", () => {
    expect(whatsNewToastText(entries, false)).toEqual({
      message: "2 new things in taskhold",
      opensPage: false,
    });
  });

  it("says nothing when there's nothing new", () => {
    expect(whatsNewToastText([], true)).toBeNull();
  });
});

describe("what's unread", () => {
  beforeEach(() => {
    const kept = new Map([["taskhold-whats-new-seen", "set-days"]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
    return () => vi.unstubAllGlobals();
  });

  it("stays unread after its toast, until the page has been opened", () => {
    expect(takeWhatsNew(entries)).toEqual([houseInfo]);
    // The next start has no toast for it, and it's still unread
    expect(takeWhatsNew(entries)).toEqual([]);
    expect(unreadWhatsNew()).toEqual(["house-info"]);

    markWhatsNewRead();
    expect(unreadWhatsNew()).toEqual([]);
  });

  it("adds what comes later to what's unread already", () => {
    takeWhatsNew(entries);
    takeWhatsNew([{ ...houseInfo, id: "meals" }, ...entries]);
    expect(unreadWhatsNew()).toEqual(["meals", "house-info"]);
  });
});

it("groups entries by month, newest first", () => {
  const december = { ...houseInfo, id: "meals", date: "2026-12-03" };
  expect(byMonth([december, ...entries])).toEqual([
    { month: "2026-12", entries: [december] },
    { month: "2026-11", entries: [houseInfo, setDays] },
  ]);
});
