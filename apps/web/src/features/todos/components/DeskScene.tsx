import { Piece, Scene, Shapes, type Shape } from "@/components/layout/Scene.tsx";

const LAMP: Shape[] = [
  ["art-butter", "M326 74V42L292 16", 4],
  ["art-butter", "M312 76c0-5 5-8 14-8s14 3 14 8zM288 8c10 2 16 12 14 22h-32c-1-12 7-22 18-22z"],
  ["art-paper", "M326 42v.1", 8],
];

/** The box to tick, and two lines of writing */
const WRITING: Shape[] = [
  ["art-ink", "M8 9h9v9H8z", 1.6],
  ["art-ink", "M8 26h20M8 33h13", 2],
];

/** Curled up asleep, from x = 0 */
const CAT: Shape[] = [
  ["art-coral", "M4 76c-6-18 8-32 28-32 22 0 34 14 32 32z"],
  ["art-coral", "M36 60 38 44l8 6h8l8-6 2 16c0 10-6 16-14 16s-14-6-14-16z"],
  ["art-butter", "M10 74h32", 5],
  ["art-ink", "M42 61q3 3 6 0M53 61q3 3 6 0", 1.8],
];

const TILT = [-4, 3, -2, 5, -3];

/**
 * To-dos' scene: your own desk at night. One note per to-do still open, as many as fit beside the
 * lamp, the late ones in coral. With nothing left the lamp goes out and a cat has the desk.
 */
export function DeskScene({ open, overdue }: { open: number; overdue: number }) {
  "use no memo";
  return (
    <Scene>
      {open > 0 && <path d="M272 30 186 76h150l-34-46z" fill="var(--art-butter)" opacity="0.22" />}
      {TILT.slice(0, open).map((tilt, index) => (
        <Piece key={tilt} index={index} x={24 + index * 44} y={34}>
          <g transform={`rotate(${tilt} 18 21)`}>
            <rect
              width="36"
              height="42"
              rx="4"
              fill={`var(--art-${index < overdue ? "coral" : "paper"})`}
            />
            <Shapes shapes={WRITING} />
          </g>
        </Piece>
      ))}
      {open === 0 && (
        <Piece index={0} x={196}>
          <Shapes shapes={CAT} />
        </Piece>
      )}
      <Shapes shapes={LAMP} />
    </Scene>
  );
}
