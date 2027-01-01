import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { chromium } from "@playwright/test";

const ROOT = path.resolve(import.meta.dirname, "..");
const PUBLIC = path.join(ROOT, "apps/web/public");
const MOBILE = path.join(ROOT, "apps/mobile/assets");

type Slab = { attrs: string; token: string };

function readMark(): { house: string; slabs: Slab[] } {
  const source = readFileSync(path.join(ROOT, "apps/web/src/components/Wordmark.tsx"), "utf8");
  const house = /<clipPath[^>]*>\s*<path d="([^"]+)"/.exec(source)?.[1];
  const slabs = [...source.matchAll(/<rect ([^/]*?) fill="var\(--([\w-]+)\)" \/>/g)].map(
    ([, attrs = "", token = ""]) => ({ attrs, token }),
  );
  if (!house || slabs.length === 0) throw new Error("LogoMark's clip path or rects not found");
  return { house, slabs };
}

function lightToken(name: string): string {
  const css = readFileSync(path.join(ROOT, "apps/web/src/styles/globals.css"), "utf8");
  const value = new RegExp(`--${name}:\\s*(#[0-9a-f]{3,8});`, "i").exec(css)?.[1];
  if (!value) throw new Error(`--${name} not found in globals.css`);
  return value;
}

const mark = readMark();
const canvas = lightToken("canvas");

function slabRects(fill: (token: string) => string, indent: string): string {
  return mark.slabs.map((s) => `${indent}<rect ${s.attrs} fill="${fill(s.token)}"/>`).join("\n");
}

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <clipPath id="house">
    <path d="${mark.house}"/>
  </clipPath>
  <g clip-path="url(#house)">
${slabRects(lightToken, "    ")}
  </g>
</svg>
`;

function iconSvg(px: number, size: number, background: string | null, fill: string | null) {
  const scale = (px * size) / 26.2;
  const tx = px / 2 - 16 * scale;
  const ty = px / 2 - 15.75 * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${px} ${px}">
  ${background ? `<rect width="${px}" height="${px}" fill="${background}"/>` : ""}
  <defs><clipPath id="h"><path d="${mark.house}"/></clipPath></defs>
  <g transform="translate(${tx} ${ty}) scale(${scale})"><g clip-path="url(#h)">
${slabRects((token) => fill ?? lightToken(token), "  ")}
  </g></g></svg>`;
}

const APP_ICON_SIZE = 0.57;

const ANDROID_MASK_SIZE = 0.42;

const PNGS: { file: string; svg: string; px: number; folder?: string }[] = [
  { file: "icon-192.png", px: 192, svg: iconSvg(192, APP_ICON_SIZE, canvas, null) },
  { file: "icon-512.png", px: 512, svg: iconSvg(512, APP_ICON_SIZE, canvas, null) },
  { file: "apple-touch-icon.png", px: 180, svg: iconSvg(180, APP_ICON_SIZE, canvas, null) },
  { file: "badge.png", px: 96, svg: iconSvg(96, 0.82, null, "#ffffff") },
  { file: "icon.png", px: 1024, svg: iconSvg(1024, APP_ICON_SIZE, canvas, null), folder: MOBILE },
  {
    file: "adaptive-icon.png",
    px: 1024,
    svg: iconSvg(1024, ANDROID_MASK_SIZE, null, null),
    folder: MOBILE,
  },
];

writeFileSync(path.join(PUBLIC, "favicon.svg"), favicon);

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const { file, px, svg, folder = PUBLIC } of PNGS) {
    await page.setViewportSize({ width: px, height: px });
    await page.setContent(
      `<style>html,body{margin:0;background:transparent}svg{display:block}</style>${svg}`,
    );
    await page.locator("svg").screenshot({ path: path.join(folder, file), omitBackground: true });
  }
} finally {
  await browser.close();
}

console.log(
  `Wrote favicon.svg and ${PNGS.map((p) => p.file).join(", ")} to apps/web/public and apps/mobile/assets`,
);
