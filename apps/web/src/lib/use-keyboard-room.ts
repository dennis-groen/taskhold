import { useEffect, useState } from "react";

import { keyboardTakesRoom, tallestSeen } from "./keyboard-room.ts";

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight });

/** Whether a touch device's keyboard is up and has made the page shorter (keyboard-room.ts) */
export function useKeyboardTakesRoom(): boolean {
  const [takesRoom, setTakesRoom] = useState(false);
  useEffect(() => {
    let tallest = windowSize();
    const onResize = () => {
      const now = windowSize();
      tallest = tallestSeen(tallest, now);
      setTakesRoom(
        window.matchMedia("(pointer: coarse)").matches && keyboardTakesRoom(tallest, now),
      );
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return takesRoom;
}
