import { describe, expect, it } from "vitest";

import {
  downloadProgress,
  readDownloadList,
  switchesOnReturn,
  switchOutcome,
} from "./new-version.ts";

const minutes = (count: number) => Temporal.Duration.from({ minutes: count });
const seconds = (count: number) => Temporal.Duration.from({ seconds: count });

// Came back after an hour, just now, without touching anything
const justBack = { hiddenFor: minutes(60), sinceReturn: seconds(0), busy: false };

describe("switching to a new version when the app comes back", () => {
  it("switches after half an hour or more in the background", () => {
    expect(switchesOnReturn({ ...justBack, hiddenFor: minutes(30) })).toBe(true);
    expect(switchesOnReturn({ ...justBack, hiddenFor: minutes(60 * 24) })).toBe(true);
  });

  it("waits when the person only looked away for a moment", () => {
    expect(switchesOnReturn({ ...justBack, hiddenFor: minutes(29) })).toBe(false);
  });

  it("waits while a sheet is open, a field is in use, or something was touched", () => {
    expect(switchesOnReturn({ ...justBack, busy: true })).toBe(false);
  });

  it("still switches when the new version turns up a few seconds after coming back", () => {
    expect(switchesOnReturn({ ...justBack, sinceReturn: seconds(10) })).toBe(true);
  });

  it("waits for the next return once the person has had time to start reading", () => {
    expect(switchesOnReturn({ ...justBack, sinceReturn: seconds(11) })).toBe(false);
  });
});

describe("how a switch by hand went, after its reload", () => {
  it("switched when the page now runs another build", () => {
    expect(switchOutcome("2026-12-08T10:00:00Z", "2026-12-08T11:00:00Z")).toBe("switched");
  });

  it("didn't when the reload came back to the build it left", () => {
    expect(switchOutcome("2026-12-08T10:00:00Z", "2026-12-08T10:00:00Z")).toBe("same");
  });
});

describe("how far a new version has downloaded", () => {
  const base = "https://taskhold.example/sw.js";
  const app = { url: "assets/index-a1b2.js", revision: null, size: 300 };
  const page = { url: "index.html", revision: "abc", size: 699 };
  const icon = { url: "assets/icon-c3d4.svg", revision: null, size: 1 };
  // Where Workbox keeps each: by address, with the revision when the name doesn't change
  const appKey = "https://taskhold.example/assets/index-a1b2.js";
  const pageKey = "https://taskhold.example/index.html?__WB_REVISION__=abc";
  const iconKey = "https://taskhold.example/assets/icon-c3d4.svg";

  it("counts by size, saying 100% only once everything is there", () => {
    const progress = downloadProgress([app, page, icon], base);
    expect(progress(new Set())).toBe(0);
    expect(progress(new Set([appKey]))).toBe(30);
    expect(progress(new Set([appKey, pageKey]))).toBe(99);
    expect(progress(new Set([appKey, pageKey, iconKey]))).toBe(100);
  });

  it("leaves out the files the device had when the download started", () => {
    const progress = downloadProgress([app, page, icon], base);
    expect(progress(new Set([pageKey]))).toBe(0);
    expect(progress(new Set([pageKey, appKey]))).toBe(99);
  });

  it("is done when the device already had everything", () => {
    const progress = downloadProgress([app], base);
    expect(progress(new Set([appKey]))).toBe(100);
  });

  it("reads the build's list of files, and nothing else", () => {
    const file = { url: "index.html", revision: "abc", size: 10 };
    expect(readDownloadList([file, { ...file, revision: null }])).toEqual([
      file,
      { ...file, revision: null },
    ]);
    expect(readDownloadList({ files: [file] })).toBeNull();
    expect(readDownloadList([{ ...file, size: "10" }])).toBeNull();
  });
});
