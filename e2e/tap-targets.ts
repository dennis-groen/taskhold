import { readFileSync } from "node:fs";
import path from "node:path";

import type { Page } from "@playwright/test";

const TARGET = 44;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [role="checkbox"], [role="radio"], [role="switch"]';

export type Miss = { control: string; down: number; across: number; covered: string | null };

async function nextFrame() {
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

function labelsOf(control: HTMLElement): HTMLLabelElement[] {
  return control instanceof HTMLInputElement ||
    control instanceof HTMLSelectElement ||
    control instanceof HTMLTextAreaElement ||
    control instanceof HTMLButtonElement
    ? [...(control.labels ?? [])]
    : [];
}

function reaches(control: HTMLElement, hit: Element | null): boolean {
  if (!hit) return false;
  if (control.contains(hit)) return true;
  return labelsOf(control).some((label) => label.contains(hit));
}

function nameOf(control: HTMLElement): string {
  const labelledBy = control.getAttribute("aria-labelledby");
  const text =
    control.getAttribute("aria-label") ||
    (labelledBy && document.getElementById(labelledBy)?.textContent) ||
    labelsOf(control)
      .map((label) => label.textContent)
      .join(" ") ||
    control.textContent ||
    control.getAttribute("role") ||
    control.tagName.toLowerCase();
  return text.trim().replaceAll(/\s+/g, " ").slice(0, 50);
}

function describe(element: Element | null): string | null {
  return element ? `<${element.tagName.toLowerCase()} ${element.className}>`.slice(0, 90) : null;
}

function reach(
  control: HTMLElement,
  [x, y, dx, dy]: [number, number, number, number],
  target: number,
): { length: number; covered: Element | null } {
  for (let step = 1; step <= target; step++) {
    const hit = document.elementFromPoint(x + dx * step, y + dy * step);
    if (!reaches(control, hit))
      return { length: step - 1, covered: hit && !hit.contains(control) ? hit : null };
  }
  return { length: target, covered: null };
}

function throughMiddle(control: HTMLElement, [x, y]: [number, number], target: number) {
  const up = reach(control, [x, y, 0, -1], target);
  const below = reach(control, [x, y, 0, 1], target);
  const left = reach(control, [x, y, -1, 0], target);
  const right = reach(control, [x, y, 1, 0], target);
  return {
    down: up.length + 1 + below.length,
    across: left.length + 1 + right.length,
    covered: [up, below, left, right].find((run) => run.covered)?.covered ?? null,
  };
}

function tappable(control: HTMLElement): boolean {
  if (control.closest("[inert], [aria-hidden='true']")) return false;
  const menu = document.querySelector("[role='menu']");
  if (menu && !menu.contains(control)) return false;
  if (!control.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
  const box = control.getBoundingClientRect();
  if (box.width <= 2 || box.height <= 2) return false;
  return !(control.tagName === "A" && getComputedStyle(control).display === "inline");
}

async function measure(control: HTMLElement, target: number): Promise<Miss | null> {
  control.scrollIntoView({ block: "center", inline: "center" });
  await nextFrame();
  await nextFrame();
  if (!control.isConnected) return null;
  const box = control.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return null;
  const middle = document.elementFromPoint(x, y);
  if (!reaches(control, middle))
    return { control: nameOf(control), down: 0, across: 0, covered: describe(middle) };
  const { down, across, covered } = throughMiddle(control, [x, y], target);
  if (down >= target && across >= target) return null;
  return { control: nameOf(control), down, across, covered: describe(covered) };
}

async function missesInPage(selector: string, target: number): Promise<Miss[]> {
  const misses: Miss[] = [];
  for (const control of document.querySelectorAll<HTMLElement>(selector)) {
    if (!tappable(control)) continue;
    const miss = await measure(control, target);
    if (miss) misses.push(miss);
  }
  scrollTo(0, 0);
  return misses;
}

const IN_PAGE = [
  nextFrame,
  labelsOf,
  reaches,
  nameOf,
  describe,
  reach,
  throughMiddle,
  tappable,
  measure,
  missesInPage,
  `return missesInPage(${JSON.stringify(FOCUSABLE)}, ${TARGET});`,
].join("\n");

async function stillMotion(page: Page) {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(
      "*, *::before, *::after { transition: none !important; animation: none !important; }",
    );
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
}

type AllowlistEntry = { page: string; control: string; reason: string };

const ALLOWLIST = path.join(import.meta.dirname, "tap-target-allowlist.json");

function readAllowlist(): AllowlistEntry[] {
  const parsed: unknown = JSON.parse(readFileSync(ALLOWLIST, "utf8"));
  if (!Array.isArray(parsed)) throw new Error(`${ALLOWLIST} isn't a list`);
  return parsed.map((entry: unknown) => {
    const { page, control, reason } = (entry ?? {}) as Partial<AllowlistEntry>;
    if (typeof page !== "string" || typeof control !== "string" || typeof reason !== "string")
      throw new Error(`${ALLOWLIST}: each entry needs page, control and reason`);
    return { page, control, reason };
  });
}

export const pageKey = (pagePath: string) =>
  pagePath.replaceAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id");

export function isAllowed(page: string, miss: Miss): boolean {
  return readAllowlist().some(
    (entry) => entry.page === page && miss.control.startsWith(entry.control),
  );
}

export async function tapTargetMisses(page: Page): Promise<Miss[]> {
  await stillMotion(page);
  return page.evaluate<Miss[]>(`(async () => {\n${IN_PAGE}\n})()`);
}

export function describeMiss({ control, down, across, covered }: Miss): string {
  return (
    `"${control}": taps reach it across ${across}px and down ${down}px` +
    (covered ? `; ${covered} is over its edge` : "")
  );
}

export async function checkTapTargets(
  page: Page,
  pages: string[],
): Promise<{ misses: string[]; fixed: string[] }> {
  const allowed = readAllowlist();
  const misses: string[] = [];
  const stillMissing = new Set<AllowlistEntry>();
  for (const pagePath of pages) {
    await page.goto(pagePath);
    await page.getByRole("main").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState("networkidle");
    const key = pageKey(pagePath);
    for (const miss of await tapTargetMisses(page)) {
      const entry = allowed.find(
        (each) => each.page === key && miss.control.startsWith(each.control),
      );
      if (entry) stillMissing.add(entry);
      else misses.push(`${key}: ${describeMiss(miss)}`);
    }
  }
  const checked = new Set(pages.map(pageKey));
  const fixed = allowed
    .filter((entry) => checked.has(entry.page) && !stillMissing.has(entry))
    .map((entry) => `${entry.page}: "${entry.control}"`);
  return { misses, fixed };
}
