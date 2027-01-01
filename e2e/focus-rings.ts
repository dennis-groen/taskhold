import {
  devices,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";

type Clip = { control: string; sides: string[]; container: string };
type Side = "left" | "top" | "right" | "bottom";
type Dock = "open" | "folded";

const VIEWPORTS: [string, BrowserContextOptions][] = [
  ["phone", devices["Pixel 7"]],
  ["desktop", { viewport: { width: 1280, height: 800 } }],
];

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

async function nextFrame() {
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

function ringWidth(element: Element): number {
  const style = getComputedStyle(element);
  let widest = 0;
  for (const shadow of style.boxShadow === "none" ? [] : style.boxShadow.split(/,(?![^(]*\))/)) {
    const lengths = [...shadow.matchAll(/(-?[\d.]+)px/g)].map((match) => Number(match[1]));
    const [, , blur, spread] = lengths;
    if (!shadow.includes("inset") && blur !== undefined && spread !== undefined)
      widest = Math.max(widest, spread + Math.max(0, blur));
  }
  if (style.outlineStyle !== "none")
    widest = Math.max(widest, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset));
  return widest;
}

function controlName(control: Element): string {
  const name = control.getAttribute("aria-label") || control.textContent || control.tagName;
  return name.trim().replaceAll(/\s+/g, " ").slice(0, 50);
}

function unchecked(seen: Set<Element>): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (control) =>
      !seen.has(control) &&
      !control.closest("[inert], [aria-hidden='true']") &&
      control.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
  );
}

async function focusRing(control: HTMLElement) {
  const chain: Element[] = [];
  for (let node: Element | null = control; node && chain.length < 5; node = node.parentElement)
    chain.push(node);
  control.blur();
  await nextFrame();
  const before = chain.map(ringWidth);
  control.focus({ focusVisible: true, preventScroll: true });
  await nextFrame();
  await nextFrame();
  if (document.activeElement !== control) return null;
  const element = chain.find((node, i) => ringWidth(node) > (before[i] ?? 0));
  const box = element?.getBoundingClientRect();
  if (!element || !box || box.width === 0 || box.height === 0) return null;
  return { element, box, width: ringWidth(element) };
}

function cutSides(box: DOMRect, width: number, container: Element): Side[] {
  const style = getComputedStyle(container);
  const outer = container.getBoundingClientRect();
  const left = outer.left + parseFloat(style.borderLeftWidth);
  const top = outer.top + parseFloat(style.borderTopWidth);
  const inside = {
    left,
    top,
    right: left + container.clientWidth,
    bottom: top + container.clientHeight,
  };
  const crosses = (side: Side) => {
    const out = side === "left" || side === "top" ? -1 : 1;
    const past = out * (box[side] - inside[side]);
    return past + width > 0.5 && past <= 1;
  };
  const sides: Side[] = [
    ...(style.overflowX === "visible" ? [] : (["left", "right"] as const)),
    ...(style.overflowY === "visible" ? [] : (["top", "bottom"] as const)),
  ];
  return sides.filter(crosses);
}

async function settle(dock: Dock): Promise<number> {
  const home = dock === "open" ? 0 : (document.documentElement.scrollHeight - innerHeight) / 2;
  scrollTo(0, 0);
  await nextFrame();
  for (let y = 0; y < home; y += 40) {
    scrollTo(0, y);
    await nextFrame();
  }
  scrollTo(0, home);
  await nextFrame();
  return home;
}

async function clippedRings(dock: Dock): Promise<Clip[]> {
  const home = await settle(dock);
  const clips: Clip[] = [];
  const seen = new Set<Element>();
  for (let round = 0, controls = unchecked(seen); round < 3 && controls.length > 0; round++) {
    for (const control of controls) {
      seen.add(control);
      scrollTo(0, home);
      const ring = await focusRing(control);
      if (!ring) continue;
      for (let a = ring.element.parentElement; a && a !== document.documentElement;) {
        const sides = cutSides(ring.box, ring.width, a);
        if (sides.length > 0)
          clips.push({ control: controlName(control), sides, container: a.className.slice(0, 80) });
        a = a.parentElement;
      }
    }
    controls = unchecked(seen);
  }
  return clips;
}

function stillMotion() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    "*, *::before, *::after { transition: none !important; animation: none !important; }",
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

const IN_PAGE = [
  `const FOCUSABLE = ${JSON.stringify(FOCUSABLE)};`,
  nextFrame,
  ringWidth,
  controlName,
  unchecked,
  focusRing,
  cutSides,
  settle,
  clippedRings,
  stillMotion,
  "window.clippedRings = clippedRings;",
  "stillMotion();",
].join("\n");

declare global {
  interface Window {
    clippedRings?: typeof clippedRings;
  }
}

const TABS_PER_VIEWPORT = 4;

async function checkPage(page: Page, pagePath: string): Promise<Clip[]> {
  await page.goto(pagePath);
  await page.getByRole("main").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Tab");
  const clips: Clip[] = [];
  for (const dock of ["open", "folded"] as const) {
    clips.push(
      ...(await page.evaluate((at) => {
        if (!window.clippedRings) throw new Error("The focus-ring check didn't load");
        return window.clippedRings(at);
      }, dock)),
    );
  }
  return clips;
}

export async function checkFocusRings(
  browser: Browser,
  baseURL: string,
  pages: string[],
  signIn: (page: Page) => Promise<string | null>,
): Promise<string[]> {
  const found = new Map<string, Set<string>>();
  const record = (label: string, pagePath: string, clips: Clip[]) => {
    for (const clip of clips) {
      const ring = `${label}: "${clip.control}" cut ${clip.sides.join(", ")} by <${clip.container}>`;
      const on = found.get(ring) ?? new Set();
      found.set(ring, on.add(pagePath.replace(/[0-9a-f-]{36}$/, ":id")));
    }
  };
  const perViewport = async ([label, contextOptions]: (typeof VIEWPORTS)[number]) => {
    const context = await browser.newContext({ ...contextOptions, baseURL });
    const tabContexts: BrowserContext[] = [];
    try {
      await context.addInitScript(IN_PAGE);
      const first = await context.newPage();
      const firstList = await signIn(first);
      const queue = [...pages, ...(firstList ? [firstList] : [])];
      const storageState = await context.storageState();
      const tabs = [first];
      while (tabs.length < Math.min(TABS_PER_VIEWPORT, queue.length)) {
        const tabContext = await browser.newContext({ ...contextOptions, baseURL, storageState });
        tabContexts.push(tabContext);
        await tabContext.addInitScript(IN_PAGE);
        tabs.push(await tabContext.newPage());
      }
      await Promise.all(
        tabs.map(async (tab) => {
          for (let pagePath = queue.shift(); pagePath; pagePath = queue.shift())
            record(label, pagePath, await checkPage(tab, pagePath));
        }),
      );
    } finally {
      await Promise.all([context, ...tabContexts].map((each) => each.close()));
    }
  };
  await Promise.all(VIEWPORTS.map(perViewport));
  return [...found]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([ring, on]) => `${ring}\n    on ${[...on].toSorted().join(", ")}`);
}
