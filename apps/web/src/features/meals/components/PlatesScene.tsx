import { Piece, Scene, Shapes, type Shape } from "@/components/layout/Scene.tsx";

const PLATE: Shape = ["art-paper", "M-21 0a21 21 0 0 1 42 0 21 21 0 0 1-42 0z"];

/** Drawn centred on 0, inside a plate's 15. A week has seven, so no two days look the same. */
const DISHES: Shape[][] = [
  // Pasta
  [
    ["art-butter", "M-9 1c2-10 16-10 18 0S-3 10-5 2 5-3 5 2", 3],
    ["art-coral", "M-2-1a3 3 0 0 1 6 0 3 3 0 0 1-6 0z"],
  ],
  // Curry and rice
  [
    ["art-butter", "M-12 0a12 12 0 0 1 24 0z"],
    ["art-leaf", "M-12 0a12 12 0 0 0 24 0z"],
  ],
  // Egg on toast
  [
    ["art-coral", "M-6-11H6q5 0 5 5V6q0 5-5 5H-6q-5 0-5-5V-6q0-5 5-5z"],
    ["art-paper", "M-7 0a7 7 0 0 1 14 0A7 7 0 0 1-7 0z"],
    ["art-butter", "M-4 0a4 4 0 0 1 8 0 4 4 0 0 1-8 0z"],
  ],
  // Lasagne
  [
    ["art-coral", "M-11-9h22v18h-22z"],
    ["art-butter", "M-11-6h22M-11 0h22M-11 6h22", 2.5],
  ],
  // Fish
  [
    ["art-sky", "M-13 0C-8-9 2-9 6-1l7-6v14L6 1C2 9-8 9-13 0z"],
    ["art-ink", "M-7-1v.1", 2.5],
  ],
  // Soup
  [
    ["art-coral", "M-12 0a12 12 0 0 1 24 0 12 12 0 0 1-24 0z"],
    ["art-paper", "M-5-2c3-4 7-4 10 0M-4 4c3-3 5-3 8 0", 2.5],
  ],
  // Salad
  [
    ["art-leaf", "M-12 0a12 12 0 0 1 24 0 12 12 0 0 1-24 0z"],
    ["art-coral", "M-8-3a4 4 0 0 1 8 0 4 4 0 0 1-8 0z"],
    ["art-butter", "M2 4a3 3 0 0 1 6 0 3 3 0 0 1-6 0z"],
  ],
];

/**
 * Meals' scene: the week's table, a plate per day over the day's letter. A planned lunch is
 * served; an empty day is a bare outline. Today's letter is circled.
 */
export function PlatesScene({
  days,
  today,
}: {
  days: { date: string; planned: boolean }[];
  today: string;
}) {
  "use no memo";
  return (
    <Scene floor={false}>
      {days.map(({ date, planned }, index) => (
        <Piece key={index} index={index} x={33 + index * 49} y={26}>
          {planned ? (
            <Shapes shapes={[PLATE, ...(DISHES[index] ?? [])]} />
          ) : (
            <circle
              r="20"
              fill="#0002"
              stroke="currentColor"
              opacity="0.6"
              strokeWidth="2"
              strokeDasharray="5 4.5"
            />
          )}
          {date === today && <circle cy="37" r="10" fill="var(--art-paper)" />}
          <text
            y="41"
            textAnchor="middle"
            className="text-[11px] font-[750]"
            fill={date === today ? "var(--meal-slab)" : "currentColor"}
          >
            {"MTWTFSS"[index]}
          </text>
        </Piece>
      ))}
    </Scene>
  );
}
