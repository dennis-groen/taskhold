import { Piece, Scene, Shapes, type Shape } from "@/components/layout/Scene.tsx";
import { toneFor } from "@/lib/member-tone.ts";

import type { Chore } from "../chores.api.ts";

/** Hung from y = 0, centred on x = 0: a T-shirt, socks, a towel and trousers */
const WASHING = [
  "M-9 0c2 5 16 5 18 0l12 7-5 11-6-3v25h-20V15l-6 3-5-11z",
  "M-13 0h10v20c0 3 1 4 3 6 3 3 0 9-5 7-6-2-8-5-8-10zM4 0h10v20c0 3 1 4 3 6 3 3 0 9-5 7-6-2-8-5-8-10z",
  "M-16 0h32v26h-32zm0 30h32v8h-32z",
  "M-12 0h24l3 44H4L0 14l-4 30h-11z",
];

const LINE: Shape[] = [
  ["art-paper", "M24 76V5M336 76V5", 5],
  ["art-paper", "M24 8Q180 26 336 8", 2],
];
const PEGS: Shape[] = [["art-butter", "M-8-4v8M8-4v8", 3.5]];

/** How many the line holds before it's crowded */
const ROOM = 7;

/** How far the line has sagged at `x` */
const lineAt = (x: number) => {
  const along = (x - 24) / 312;
  return 8 + 36 * along * (1 - along);
};

/**
 * Chores' scene: the washing line. One piece per chore, in the colour of whoever does it and white
 * for anyone's. What's late or due today hangs solid; what's coming up is faint.
 */
export function WashingScene({ chores, dueNow }: { chores: Chore[]; dueNow: number }) {
  "use no memo";
  return (
    <Scene>
      <Shapes shapes={LINE} />
      {chores.slice(0, ROOM).map(({ id, assignee }, index) => {
        const x = 54 + index * 42;
        return (
          <Piece key={id} index={index} x={x} y={lineAt(x)} hangs faint={index >= dueNow}>
            <path
              data-tone={assignee ? toneFor(assignee.name) : undefined}
              fill={assignee ? "var(--tone-bg)" : "var(--art-paper)"}
              d={WASHING[index % WASHING.length]}
            />
            <Shapes shapes={PEGS} />
          </Piece>
        );
      })}
    </Scene>
  );
}
