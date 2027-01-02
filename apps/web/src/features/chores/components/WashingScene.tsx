import { Piece, Scene, Shapes, type Shape } from "@/components/layout/Scene.tsx";
import { SHIRT, SOCKS, TROUSERS } from "@/components/layout/scene-drawings.ts";
import { toneFor } from "@taskhold/core/lib/member-tone.ts";

import type { Chore } from "@taskhold/core/features/chores/chores.api.ts";

const WASHING = [SHIRT, SOCKS, "M-16 0h32v26h-32zm0 30h32v8h-32z", TROUSERS];

const LINE: Shape[] = [
  ["art-paper", "M24 76V5M336 76V5", 5],
  ["art-paper", "M24 8Q180 26 336 8", 2],
];
const PEGS: Shape[] = [["art-butter", "M-8-4v8M8-4v8", 3.5]];

const ROOM = 7;

const lineAt = (x: number) => {
  const along = (x - 24) / 312;
  return 8 + 36 * along * (1 - along);
};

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
