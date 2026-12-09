// `pnpm screenshots --focus-rings`: fails when a container clips a focus ring. A ring (`ring-*`) is
// a box-shadow drawn outside the control, so an `overflow-hidden` fold or a scroller around the
// control cuts it off; apps/web/DESIGN.md (Focus) says how to give it room. On every page, at phone
// and desktop width, with the dock open and folded, this focuses each control in turn and measures
// its ring against every ancestor that clips. Sheets, dialogs and menus aren't opened.
import {
  devices,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
} from "@playwright/test";

/** Where a ring is cut, and by which container */
type Clip = { control: string; sides: string[]; container: string };
type Side = "left" | "top" | "right" | "bottom";
type Dock = "open" | "folded";

const VIEWPORTS: [string, BrowserContextOptions][] = [
  ["phone", devices["Pixel 7"]],
  ["desktop", { viewport: { width: 1280, height: 800 } }],
];

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// The functions from here to clippedRings run inside the page (IN_PAGE below): they use only each
// other, FOCUSABLE and the DOM

async function nextFrame() {
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

/** The widest outside spread among an element's box-shadows and outline */
function ringWidth(element: Element): number {
  const style = getComputedStyle(element);
  let widest = 0;
  for (const shadow of style.boxShadow === "none" ? [] : style.boxShadow.split(/,(?![^(]*\))/)) {
    const lengths = [...shadow.matchAll(/(-?[\d.]+)px/g)].map((match) => Number(match[1]));
    if (!shadow.includes("inset") && lengths.length >= 4)
      widest = Math.max(widest, lengths[3] + Math.max(0, lengths[2]));
  }
  if (style.outlineStyle !== "none")
    widest = Math.max(widest, parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset));
  return widest;
}

function controlName(control: Element): string {
  const name = control.getAttribute("aria-label") || control.textContent || control.tagName;
  return name.trim().replaceAll(/\s+/g, " ").slice(0, 50);
}

/** Controls on screen that haven't been checked yet */
function unchecked(seen: Set<Element>): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (control) =>
      !seen.has(control) &&
      !control.closest("[inert], [aria-hidden='true']") &&
      control.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
  );
}

/**
 * Focuses the control as if reached with Tab, and returns what draws its ring: the control
 * itself, or the nearest ancestor whose ring grew (a field's ring is often on its wrapper)
 */
async function focusRing(control: HTMLElement) {
  const chain: Element[] = [];
  for (let node: Element | null = control; node && chain.length < 5; node = node.parentElement)
    chain.push(node);
  control.blur();
  await nextFrame();
  const before = chain.map(ringWidth);
  // preventScroll: scrolling up a little would unfold the dock
  control.focus({ focusVisible: true, preventScroll: true });
  await nextFrame();
  await nextFrame();
  if (document.activeElement !== control) return null;
  const element = chain.find((node, i) => ringWidth(node) > before[i]);
  const box = element?.getBoundingClientRect();
  if (!element || !box || box.width === 0 || box.height === 0) return null;
  return { element, box, width: ringWidth(element) };
}

/**
 * The sides of a container's inside that a ring crosses. A side counts only when the control
 * itself is inside the container on that side: one scrolled partly out of a scroller is cut by
 * design.
 */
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
  // -1 on the left and top, where outward is smaller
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

/**
 * Scrolls to where every control is checked from: the top, where the dock is open, or halfway
 * down. The dock folds after scrolling down partway in small steps (lib/use-scroll-collapse.ts),
 * and a round + stands in for it; a jump back there later keeps the fold.
 */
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

/**
 * Focuses each control on the page and reports every ring a container clips. Focusing can reveal
 * more controls (the dock's field opens the Buy again chips), so it looks again until nothing new
 * turns up.
 */
async function clippedRings(dock: Dock): Promise<Clip[]> {
  const home = await settle(dock);
  const clips: Clip[] = [];
  const seen = new Set<Element>();
  for (let round = 0, controls = unchecked(seen); round < 3 && controls.length > 0; round++) {
    for (const control of controls) {
      seen.add(control);
      // In case the last control's focus handler moved the page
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

/** Turns off transitions and animations, so a ring is read at its full width, not partway in */
function stillMotion() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    "*, *::before, *::after { transition: none !important; animation: none !important; }",
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}

/**
 * The page side, as one init script: it can't import, so it's put together from the functions'
 * own source (Node strips their types). Init scripts run despite the app's Content Security Policy.
 */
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

/**
 * Pages checked at once at each width. The check waits on animation frames far more than it
 * computes, so pages side by side finish in about a third of the time one after another takes.
 * Each tab gets a browser context, and so a window, of its own: a background tab in a shared window
 * gets its animation frames held back, which made the check slower than doing one page at a time.
 */
const TABS_PER_VIEWPORT = 4;

/** Focuses every control on one page, with the dock open and folded, and returns its clips */
async function checkPage(page: Page, pagePath: string): Promise<Clip[]> {
  await page.goto(pagePath);
  await page.getByRole("main").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  // Marks the page as used from the keyboard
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

/**
 * Checks every page at phone and desktop width and returns each clipped ring, one line per ring
 * with the pages it showed on (the nav and the dock are on all of them). `signIn` starts a demo
 * household in the context and returns the first list's path. Both widths run at once, each with
 * its own household, and each spreads its pages over a few tabs.
 */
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
      // The other tabs sign in as the first did, so all of them check one household
      const storageState = await context.storageState();
      const tabs = [first];
      while (tabs.length < Math.min(TABS_PER_VIEWPORT, queue.length)) {
        const tabContext = await browser.newContext({ ...contextOptions, baseURL, storageState });
        tabContexts.push(tabContext);
        await tabContext.addInitScript(IN_PAGE);
        tabs.push(await tabContext.newPage());
      }
      // Each tab takes the next page until none are left; results are recorded per page, so the
      // report reads the same whichever tab checked what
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
  // Sorted, so the report doesn't depend on which tab finished first
  return [...found]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([ring, on]) => `${ring}\n    on ${[...on].toSorted().join(", ")}`);
}
