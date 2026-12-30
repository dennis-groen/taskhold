import { useEffect, useState } from "react";

type KeyboardOffset = {
  offset: number;
  available: number;
};

export function useKeyboardOffset(active: boolean): KeyboardOffset | null {
  const [keyboard, setKeyboard] = useState<KeyboardOffset | null>(null);
  if (!active && keyboard !== null) setKeyboard(null);

  useEffect(() => {
    if (!active) return undefined;
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const sync = () => {
      const offset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const keyboardUp = window.innerHeight - vv.height > 100;
      const next = keyboardUp
        ? { offset, available: Math.max(220, Math.floor(vv.height - 32)) }
        : null;
      setKeyboard((prev) =>
        prev?.offset === next?.offset && prev?.available === next?.available ? prev : next,
      );
    };
    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
    };
  }, [active]);

  return active ? keyboard : null;
}
