import { describe, expect, it } from "vitest";

import {
  downloadedPercent,
  downloadKey,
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

  it("keys a file by its address, with its revision when it has one", () => {
    expect(downloadKey({ url: "assets/index-a1b2.js", revision: null, size: 1 }, base)).toBe(
      "https://taskhold.example/assets/index-a1b2.js",
    );
    expect(downloadKey({ url: "index.html", revision: "abc", size: 1 }, base)).toBe(
      "https://taskhold.example/index.html?__WB_REVISION__=abc",
    );
  });

  it("counts by size, rounding down so it says 100% only when everything is there", () => {
    const toDownload = [
      { key: "a", size: 300 },
      { key: "b", size: 699 },
      { key: "c", size: 1 },
    ];
    expect(downloadedPercent(toDownload, new Set())).toBe(0);
    expect(downloadedPercent(toDownload, new Set(["a"]))).toBe(30);
    expect(downloadedPercent(toDownload, new Set(["a", "b"]))).toBe(99);
    expect(downloadedPercent(toDownload, new Set(["a", "b", "c"]))).toBe(100);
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

  it("is done when nothing needed downloading", () => {
    expect(downloadedPercent([], new Set())).toBe(100);
  });
});
