// What the web build leaves out to stay small (apps/web/icon-weights.ts, color-mix-fallbacks.ts):
// only what can't be missed
import { describe, expect, it } from "vitest";

import { withoutColorMixSupports } from "../apps/web/color-mix-fallbacks.ts";
import { iconUses } from "../apps/web/icon-weights.ts";

const ICONS = 'import { BellIcon, CheckIcon as Tick } from "@/components/icons.ts";\n';
const usesOf = (code: string, file = "components/Row.tsx") =>
  Object.fromEntries(
    [...iconUses(file, ICONS + code)].map(([icon, weights]) => [icon, [...weights].toSorted()]),
  );

describe("the icon weights a file needs", () => {
  it("are the ones an icon is drawn in, regular when it doesn't say", () => {
    expect(usesOf('const a = <><BellIcon /><Tick weight={on ? "bold" : "fill"} /></>;')).toEqual({
      Bell: ["regular"],
      Check: ["bold", "fill"],
    });
  });

  it("are all of them when the weight can't be read", () => {
    expect(usesOf("const a = <BellIcon weight={weight} />;").Bell).toHaveLength(6);
    expect(usesOf("const a = <BellIcon {...props} />;").Bell).toHaveLength(6);
  });

  it("are regular and bold for an icon passed on, and what the few exceptions draw", () => {
    const passed = "const row = <Row icon={BellIcon} />;";
    expect(usesOf(passed).Bell).toEqual(["bold", "regular"]);
    expect(usesOf(`${passed} const empty = <EmptyState icon={Tick} />;`).Check).toContain(
      "duotone",
    );
    const tabs = "export const NAV = [{ icon: BellIcon }];";
    expect(usesOf(tabs, "components/layout/nav-items.ts").Bell).toContain("fill");
  });

  it("fails on another component that fills an icon it was passed", () => {
    expect(() => usesOf('const row = <Icon weight="fill" />;')).toThrow(/passed in fill/);
  });
});

describe("color-mix() fallbacks", () => {
  const mix = "@supports (color: color-mix(in lab, red, red))";

  it("go, with the @supports around the real colour", () => {
    expect(
      withoutColorMixSupports(
        `.a { top: 0; color: var(--x); ${mix} { color: color-mix(in oklab, var(--x) 60%, red); } }`,
      ).replaceAll(/\s+/g, " "),
    ).toBe(".a { top: 0; color: color-mix(in oklab, var(--x) 60%, red); }");
  });

  it("leaves a declaration alone that the block doesn't set", () => {
    const css = `.a { color: red; ${mix} { top: 0; } }`;
    expect(withoutColorMixSupports(css)).toContain("color: red;");
  });
});
