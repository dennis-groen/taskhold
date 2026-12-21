import { Piece, Scene, Shapes, type Shape } from "@/components/layout/Scene.tsx";

/** Each drawn from x = 0, standing on y = 76 */
const GOODS: { x: number; shapes: Shape[] }[] = [
  // Milk
  {
    x: 22,
    shapes: [
      ["art-paper", "M0 36 6 24h18l6 12v40H0z"],
      ["art-sky", "M6 18h18v6H6zM0 48h30v16H0z"],
    ],
  },
  // Pear
  {
    x: 62,
    shapes: [
      [
        "art-leaf",
        "M15 34c5 0 6 5 7 11 1 5 7 8 7 17 0 9-6 14-14 14S1 71 1 62c0-9 6-12 7-17 1-6 2-11 7-11z",
      ],
      ["art-ink", "M15 35c0-5 1-8 4-10", 2.5],
    ],
  },
  // Loaf
  {
    x: 100,
    shapes: [
      ["art-butter", "M0 62c0-9 7-14 15-14h26c8 0 15 5 15 14v8c0 4-2 6-6 6H6c-4 0-6-2-6-6z"],
      ["art-paper", "m15 54 4 7m9-7 4 7m9-7 4 7", 3],
    ],
  },
  // Tomato sauce
  {
    x: 166,
    shapes: [
      ["art-ink", "M3 28h24v9H3z"],
      ["art-coral", "M6 36h18q6 0 6 6v28q0 6-6 6H6q-6 0-6-6V42q0-6 6-6z"],
      ["art-paper", "M0 48h30v16H0z"],
    ],
  },
  // Lemons and a lime
  {
    x: 206,
    shapes: [
      [
        "art-butter",
        "M-1 66a13 10 0 0 1 26 0 13 10 0 0 1-26 0zM20 66a13 10 0 0 1 26 0 13 10 0 0 1-26 0z",
      ],
      ["art-leaf", "M9 50a13 10 0 0 1 26 0 13 10 0 0 1-26 0z"],
    ],
  },
  // Bottle
  {
    x: 262,
    shapes: [
      ["art-sky", "M8 14h8v16c0 6 8 7 8 16v26c0 3-2 4-4 4H4c-2 0-4-1-4-4V46c0-9 8-10 8-16z"],
      ["art-ink", "M7 8h10v8H7z"],
      ["art-paper", "M0 50h24v14H0z"],
    ],
  },
  // Cheese
  {
    x: 298,
    shapes: [
      ["art-butter", "M0 58h40v18H0z"],
      ["art-paper", "M0 58 30 42c6 2 10 8 10 16zM8 67a4 4 0 0 1 8 0 4 4 0 0 1-8 0z"],
      ["art-paper", "M26 70a3 3 0 0 1 6 0 3 3 0 0 1-6 0z"],
    ],
  },
];

/**
 * Shopping's scene: a shelf of groceries still to get. Under seven left, each one bought leaves
 * its place on the shelf empty.
 */
export function PantryScene({ toGet }: { toGet: number }) {
  "use no memo";
  return (
    <Scene>
      {GOODS.map(({ x, shapes }, index) => (
        <Piece key={x} index={index} x={x} faint={index >= toGet}>
          <Shapes shapes={shapes} />
        </Piece>
      ))}
    </Scene>
  );
}
