import { Piece, Scene, Shapes, type Shape } from "@/components/layout/Scene.tsx";
import { WINDOW, WINDOW_PANES, WINDOW_SILL } from "@/components/layout/scene-drawings.ts";
import { toneFor } from "@taskhold/core/lib/member-tone.ts";

const TREE: Shape[] = [
  ["shop-slab", "M-15 50a15 15 0 0 1 30 0 15 15 0 0 1-30 0z"],
  ["art-ink", "M0 50v25", 3],
];
const BUSH: Shape[] = [["shop-slab", "M-11 76V58a11 11 0 0 1 21-4 10 10 0 0 1 12 10v12z"]];
const DOOR: Shape[] = [
  ["meal-slab", "M-38 76V50a11 11 0 0 1 22 0v26z"],
  ["art-paper", "M-22 60v.1", 3.5],
];
const PANES: Shape[] = [
  ["art-paper", WINDOW_PANES, 2],
  ["art-ink", WINDOW_SILL, 2.5],
];

const WINDOWS = 6;

export function StreetScene({ people }: { people: { id: string; name: string }[] }) {
  "use no memo";
  const home = people.slice(0, WINDOWS);
  const width = 58 + home.length * 30;
  const left = 180 - width / 2;
  const house: Shape[] = [
    ["art-ink", `M${width - 36} 14h12V4h-12z`],
    ["cho-slab", `M-8 32 12 10h${width - 24}l20 22z`],
    ["art-paper", `M0 32h${width}v44H0z`],
  ];
  return (
    <Scene>
      <path
        d="M-60 76V40l26-18 26 18v36zM8 76V50l20-14 20 14v26zM312 76V36l24-18 24 18v40zM366 76V50h60v26z"
        opacity="0.1"
      />
      <Piece index={0} x={left - 26}>
        <Shapes shapes={TREE} />
      </Piece>
      <Piece index={1} x={left}>
        <Shapes shapes={house} />
      </Piece>
      <Piece index={1} x={left + width}>
        <Shapes shapes={DOOR} />
      </Piece>
      {home.map(({ id, name }, index) => (
        <Piece key={id} index={index + 2} x={left + 14 + index * 30} y={40}>
          <path data-tone={toneFor(name)} fill="var(--tone-bg)" d={WINDOW} />
          <Shapes shapes={PANES} />
        </Piece>
      ))}
      <Piece index={home.length + 2} x={left + width + 24}>
        <Shapes shapes={BUSH} />
      </Piece>
    </Scene>
  );
}
