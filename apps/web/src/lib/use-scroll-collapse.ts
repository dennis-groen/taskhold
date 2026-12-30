import { useEffect, useRef, useState } from "react";

const THRESHOLD = 24;
const EDGE = 8;
const MIN_SCROLL = 160;

export type ScrollFrame = {
  y: number;
  max: number;
  viewport: number;
  locked: boolean;
};

export type ScrollTrack = {
  collapsed: boolean;
  anchor: number;
  last: number;
  down: boolean;
  max: number;
  viewport: number;
};

export const START: ScrollTrack = {
  collapsed: false,
  anchor: 0,
  last: 0,
  down: true,
  max: 0,
  viewport: 0,
};

export function trackScroll(prev: ScrollTrack, frame: ScrollFrame): ScrollTrack {
  const { y, max, viewport, locked } = frame;
  const moved = { last: y, max, viewport };
  if (locked) return { ...prev, ...moved, anchor: y };

  let collapsed = prev.collapsed;
  if (max < MIN_SCROLL || y <= EDGE || y >= max - EDGE) collapsed = false;

  const delta = y - prev.last;
  const shifted = max !== prev.max || viewport !== prev.viewport || Math.abs(delta) > viewport / 2;
  if (shifted || delta === 0) {
    return { ...prev, ...moved, collapsed, anchor: shifted ? y : prev.anchor };
  }

  const down = delta > 0;
  const anchor = down === prev.down ? prev.anchor : prev.last;
  if (collapsed === prev.collapsed) {
    collapsed = foldAfterScroll(collapsed, { y, max, anchor, down });
  }
  return { ...moved, collapsed, anchor, down };
}

function foldAfterScroll(
  collapsed: boolean,
  { y, max, anchor, down }: { y: number; max: number; anchor: number; down: boolean },
): boolean {
  if (down) return collapsed || (y - anchor > THRESHOLD && max >= MIN_SCROLL && y < max - EDGE);
  return collapsed && anchor - y <= THRESHOLD;
}

function overflowHidden(element: HTMLElement): boolean {
  return /hidden|clip/.test(getComputedStyle(element).overflowY);
}

function pageLocked(): boolean {
  return overflowHidden(document.documentElement) || overflowHidden(document.body);
}

function readFrame(): ScrollFrame {
  return {
    y: window.scrollY,
    max: document.documentElement.scrollHeight - window.innerHeight,
    viewport: Math.round(window.visualViewport?.height ?? window.innerHeight),
    locked: pageLocked(),
  };
}

export function useScrollCollapse(enabled: boolean): [collapsed: boolean, expand: () => void] {
  const [collapsed, setCollapsed] = useState(false);
  const track = useRef(START);

  useEffect(() => {
    if (!enabled) return undefined;
    const { y, max, viewport } = readFrame();
    track.current = { ...START, anchor: y, last: y, max, viewport };
    let frame = 0;
    const step = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        track.current = trackScroll(track.current, readFrame());
        setCollapsed(track.current.collapsed);
      });
    };
    window.addEventListener("scroll", step, { passive: true });
    window.visualViewport?.addEventListener("resize", step);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", step);
      window.visualViewport?.removeEventListener("resize", step);
      setCollapsed(false);
    };
  }, [enabled]);

  function expand() {
    track.current = { ...track.current, collapsed: false, anchor: track.current.last };
    setCollapsed(false);
  }

  return [enabled && collapsed, expand];
}
