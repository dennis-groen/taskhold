import type { ReactNode } from "react";

import { cn } from "cn";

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

export function Scene({ floor = true, children }: { floor?: boolean; children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 360 84"
      className="pointer-events-none relative ml-auto block w-full max-w-[440px] overflow-visible select-none"
    >
      {floor && <path d="M-600 76h1360v8H-600z" opacity="0.15" />}
      {children}
    </svg>
  );
}

export function Piece({
  index,
  x,
  y = 0,
  faint = false,
  hangs = false,
  children,
}: {
  index: number;
  x: number;
  y?: number;
  faint?: boolean;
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
