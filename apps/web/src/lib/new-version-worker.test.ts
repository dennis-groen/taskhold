import { describe, expect, it } from "vitest";

import { downloadProgress, readDownloadList } from "./new-version-worker.ts";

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
