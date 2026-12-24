import type { ReactNode } from "react";

import { cn } from "cn";

/**
 * One flat shape of a drawing: the colour token it's filled with, and its path. With a third value
 * it's a line of that width instead. Drawings are tables of these rather than JSX, which would take
 * more of the offline precache. For the same reason the scenes say "use no memo": what React
 * Compiler adds to skip redrawing a few paths is bigger than the paths.
 */
export type Shape = readonly [color: string, path: string, line?: number];

export function Shapes({ shapes }: { shapes: readonly Shape[] }) {
  return shapes.map(([color, path, line]) => (
    <path
      key={path}
      d={path}
      {...(line
        ? { fill: "none", stroke: `var(--${color})`, strokeWidth: line, strokeLinecap: "round" }
        : { fill: `var(--${color})` })}
    />
  ));
}

/**
 * The picture at the foot of an area's slab: a corner of the house, drawn from what's in the area
 * right now (a plate per lunch, a lit window per person). Always 360 by 84, standing on the slab's
 * foot. Decoration for sighted people: the counts above it say the same in words, so screen
 * readers skip it.
 */
export function Scene({ floor = true, children }: { floor?: boolean; children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 360 84"
      className="pointer-events-none relative ml-auto block w-full max-w-[440px] overflow-visible select-none"
    >
      {/* The shelf, desk or street the pieces stand on, as wide as the slab, which clips it */}
      {floor && <path d="M-600 76h1360v8H-600z" opacity="0.15" />}
      {children}
    </svg>
  );
}

/**
 * One thing in a scene, set down at `x`, `y`. They land one after another as the area opens, and
 * again when the slab cheers. `faint` leaves only its place: bought, or not due yet
 * (washing stays a little clearer, or its colours turn muddy on the blue).
 */
export function Piece({
  index,
  x,
  y = 0,
  faint = false,
  hangs = false,
  children,
}: {
  /** Its turn to land */
  index: number;
  x: number;
  y?: number;
  faint?: boolean;
  /** Hangs from its top (washing) instead of standing on its foot */
  hangs?: boolean;
  children: ReactNode;
}) {
  return (
    <g
      transform={`translate(${x} ${y})`}
      className={cn(
        "transition-opacity duration-300",
        faint && (hangs ? "opacity-55" : "opacity-40"),
      )}
    >
      <g
        className={cn("scene-piece", hangs && "scene-piece-hangs")}
        style={{ animationDelay: `${index * 45}ms` }}
      >
        {children}
      </g>
    </g>
  );
}
