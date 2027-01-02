import { Piece, Scene, Shapes, type Shape } from "@/components/layout/Scene.tsx";
import {
  SHIRT,
  SOCKS,
  TROUSERS,
  WINDOW,
  WINDOW_PANES,
  WINDOW_SILL,
} from "@/components/layout/scene-drawings.ts";
import { toneFor } from "@taskhold/core/lib/member-tone.ts";
import { cn } from "cn";

import type { TodayPicture } from "@taskhold/core/features/today/today-scene.ts";

const GARMENTS = [
  [SHIRT, "M-10 20h20v7h-20z"],
  ["M-16 0h32v40h-32z", "M-16 27h32v7h-32z"],
  [TROUSERS, "M-12 0h24l.5 7h-25z"],
  [SOCKS, "M-13 5h10v5h-10zM4 5h10v5H4z"],
] as const;
const PEGS: Shape[] = [["cho-slab", "M-7-4v8M7-4v8", 3.5]];
const LETTERS = [
  ["var(--art-paper)", "M307 31l14-3 4 20-14 3z"],
  ["var(--art-sky)", "M319 29l13 3-4 20-13-3z"],
  ["var(--art-coral)", "M313 24h13v22h-13z"],
] as const;
const FLAG: Shape[] = [["meal-slab", "M334 48V26h11v8h-8v14z"]];
const MAILBOX: Shape[] = [
  ["art-ink", "M321 58v18", 4],
  ["todo-slab", "M304 60V49a9 9 0 0 1 9-9h16a9 9 0 0 1 9 9v11z"],
  ["art-paper", "M310 50h12", 2.5],
];
const CAT: Shape[] = [
  ["art-ink", "M6 76c-8-18 6-32 24-32 14 0 22 12 22 32z"],
  ["art-ink", "M34 76v-4a5 5 0 0 1 5-5h23a4.5 4.5 0 0 1 0 9z"],
  ["art-ink", "M36 54 38 38l8 6h8l8-6 2 16c0 9-6 14-14 14s-14-5-14-14z"],
  ["art-paper", "M42 55q3 3 6 0M53 55q3 3 6 0", 1.8],
];
const SILL: Shape[] = [["art-ink", WINDOW_SILL, 2.5]];

const WINDOWS = 5;
const GARMENT_ROOM = 30;
const POLE = 20;
const HOUSE_ENDS = 294;

export function TodayScene({
  picture,
  people,
  viewerName,
}: {
  picture: TodayPicture;
  people: { id: string; name: string; out: boolean }[];
  viewerName: string;
}) {
  "use no memo";
  const home = people.slice(0, WINDOWS);
  const width = 58 + home.length * 30;
  const left = HOUSE_ENDS - width;
  const line = washingLine(left + 1);
  const middle = (left + POLE) / 2;
  const chimney = left + width - 36;
  const room = left - 42;
  const washing = picture.washing.slice(0, Math.max(1, Math.floor(room / GARMENT_ROOM)));
  const gap = Math.min(37, room / Math.max(washing.length, 1));
  const size = Math.min(0.84, gap / 42);
  const house: Shape[] = [
    ["art-ink", `M${chimney} 14V4h-12v10z`],
    ["cho-slab", `M${left - 8} 32l20-22h${width - 24}l20 22z`],
    ["art-paper", `M${left} 32h${width}v44H${left}z`],
    ["meal-slab", `M${left + width - 38} 76V50a11 11 0 0 1 22 0v26z`],
    ["art-paper", `M${left + width - 21} 60v.1`, 3.5],
  ];

  return (
    <Scene>
      <Shapes shapes={line.shapes} />
      {washing.map(({ id, yours, gone }, index) => {
        const x = middle + (index - (washing.length - 1) / 2) * gap;
        const [shape, band] = GARMENTS[index % GARMENTS.length] ?? GARMENTS[0];
        return (
          <Piece key={id} index={index} x={x} y={line.at(x)} hangs>
            <g
              transform={`rotate(${line.tiltAt(x)}) scale(${size})`}
              className={cn("transition-opacity duration-300", gone && "opacity-0")}
            >
              <path fill="var(--art-paper)" d={shape} />
              {yours && <path data-tone={toneFor(viewerName)} fill="var(--tone-bg)" d={band} />}
              <Shapes shapes={PEGS} />
            </g>
          </Piece>
        );
      })}
      <g className={cn("transition-opacity duration-300", !picture.calm && "opacity-0")}>
        <g transform={`translate(${middle - 27} 15.2) scale(0.8)`}>
          <Shapes shapes={CAT} />
        </g>
        <g fill="var(--art-paper)">
          <circle cx={chimney - 5} cy="-4" r="4" />
          <circle cx={chimney + 2} cy="-12" r="5.5" />
        </g>
      </g>
      <Shapes shapes={house} />
      {home.map(({ id, name, out }, index) => (
        <g key={id} transform={`translate(${left + 14 + index * 30} 40)`}>
          <path
            data-tone={toneFor(name)}
            fill={out ? "var(--todo-slab)" : "var(--tone-bg)"}
            d={WINDOW}
          />
          <path
            d={WINDOW_PANES}
            stroke="var(--art-paper)"
            strokeWidth="2"
            opacity={out ? 0.4 : undefined}
          />
          <Shapes shapes={SILL} />
        </g>
      ))}
      {picture.post.map(({ id, gone }, index) => (
        <path
          key={id}
          d={LETTERS[index]?.[1]}
          fill={LETTERS[index]?.[0]}
          className={cn("transition-opacity duration-300", gone && "opacity-0")}
        />
      ))}
      <g className={cn("transition-opacity duration-300", !picture.flagUp && "opacity-0")}>
        <Shapes shapes={FLAG} />
      </g>
      <Shapes shapes={MAILBOX} />
    </Scene>
  );
}

function washingLine(end: number) {
  const at = (x: number) => {
    const along = (x - POLE) / (end - POLE);
    return (1 - along) ** 2 * 13 + 2 * along * (1 - along) * 24 + along ** 2 * 21;
  };
  const shapes: Shape[] = [
    ["art-paper", `M${POLE} 13Q${(POLE + end) / 2} 24 ${end} 21`, 2],
    ["art-paper", `M${POLE} 76V10`, 5],
  ];
  return {
    at,
    tiltAt: (x: number) => (Math.atan(at(x + 0.5) - at(x - 0.5)) * 180) / Math.PI,
    shapes,
  };
}
