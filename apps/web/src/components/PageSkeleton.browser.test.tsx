import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { AreaHeader, CompactHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { Scene } from "@/components/layout/Scene.tsx";

import { SkeletonSlab } from "./PageSkeleton.tsx";
import "@/styles/globals.css";

const heightOf = (element: Element | null) => element?.getBoundingClientRect().height;

it.each([360, 412, 1280])("stands exactly as tall as the real slabs at %ipx", async (width) => {
  await page.viewport(width, 800);
  const { container } = await render(
    <div className="mx-auto max-w-[680px] px-4 sm:px-6 lg:px-8">
      <AreaHeader
        title="Chores"
        meta={<Count value={3}>due</Count>}
        scene={<Scene>{null}</Scene>}
      />
      <CompactHeader back={null} title="Account" />
      <CompactHeader back={null} title="Groceries" meta={<span>3 to get</span>} />
      <SkeletonSlab shape={{ slab: "overview", title: "Chores" }} />
      <SkeletonSlab shape={{ slab: "compact", counts: false }} />
      <SkeletonSlab shape={{ slab: "compact", counts: true }} />
    </div>,
  );
  const real = [...container.querySelectorAll("header")].map(heightOf);
  const skeletons = [...container.querySelectorAll("[data-skeleton]")].map(heightOf);

  expect(real).toHaveLength(3);
  expect(skeletons).toEqual(real);
});
