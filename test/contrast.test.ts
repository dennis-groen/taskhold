import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { DARK, LIGHT, MEMBER_TONES } from "../apps/mobile/src/lib/colours.ts";

const STYLES = path.join(import.meta.dirname, "../apps/web/src/styles/globals.css");
const css = readFileSync(STYLES, "utf8");

function tokens(opening: string): Map<string, string> {
  const start = css.indexOf(opening);
  if (start === -1) throw new Error(`globals.css has no block "${opening}"`);
  const block = css.slice(start, css.indexOf("\n}", start));
  const found = block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6});/g);
  return new Map([...found].map(([, name = "", hex = ""]) => [name, hex]));
}

function luminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const share = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string): number {
  const lighter = Math.max(luminance(one), luminance(other));
  const darker = Math.min(luminance(one), luminance(other));
  return (lighter + 0.05) / (darker + 0.05);
}

const light = tokens(":root,\n.light {");
const THEMES = { light, dark: new Map([...light, ...tokens("\n.dark {")]) };

const AREAS = ["shop", "cho", "meal", "todo", "home"];
const PAIRS = [
  ["--foreground", "--canvas"],
  ["--muted-foreground", "--canvas"],
  ["--muted-foreground", "--card"],
  ["--muted-foreground", "--muted"],
  ["--destructive", "--canvas"],
  ["--destructive", "--card"],
  ["--destructive-on", "--destructive"],
  ...AREAS.flatMap((area) => [
    [`--${area}-on`, `--${area}-slab`],
    [`--${area}-fg`, "--canvas"],
    [`--${area}-fg`, "--card"],
    [`--${area}-fg`, `--${area}-tint`],
    ["--muted-foreground", `--${area}-tint`],
    [`--${area}-btn-on`, `--${area}-btn`],
    [`--${area}-tab-on`, `--${area}-tab`],
  ]),
];

describe.each(Object.entries(THEMES))("text in the %s theme", (_, theme) => {
  it.each(PAIRS)("%s reads on %s", (text = "", ground = "") => {
    const colours = [theme.get(text), theme.get(ground)];
    expect(colours).not.toContain(undefined);
    expect(contrast(colours[0] ?? "", colours[1] ?? "")).toBeGreaterThanOrEqual(4.5);
  });
});

const cssName = (name: string) =>
  `--${name.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

describe("the phone app's colours", () => {
  it.each([
    ["light", LIGHT, THEMES.light],
    ["dark", DARK, THEMES.dark],
  ])("are the web app's in the %s theme", (_, phone, web) => {
    const names = Object.keys(phone);
    expect(Object.values(phone)).toEqual(names.map((name) => web.get(cssName(name))));
  });

  it("give each housemate the same tone", () => {
    expect(MEMBER_TONES).toEqual(
      MEMBER_TONES.map((_, index) => light.get(`--member-${index + 1}`)),
    );
  });
});
