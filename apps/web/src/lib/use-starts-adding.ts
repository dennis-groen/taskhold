import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent, type RefObject } from "react";

export function useStartsAdding(field: RefObject<HTMLElement | null>): void {
  const asked = useLocation({ select: ({ state }) => state.startsAdding === true });
  const navigate = useNavigate();
  const start = useEffectEvent(() => {
    if (!field.current?.checkVisibility()) return;
    field.current.focus();
    void navigate({ to: ".", replace: true, resetScroll: false, state: { startsAdding: false } });
  });
  useEffect(() => {
    if (asked) start();
  }, [asked]);
}
