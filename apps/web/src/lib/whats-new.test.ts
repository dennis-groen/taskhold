import { describe, expect, it } from "vitest";

import { whatsNewOnStart, whatsNewToastText, type WhatsNewEntry } from "./whats-new.ts";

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
