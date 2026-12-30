import { useEffect, useState, type RefObject } from "react";

export function usePassedUnderHeader(ref: RefObject<HTMLElement | null>, shown: boolean): boolean {
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!shown || !element) return () => {};
    const header = getComputedStyle(document.documentElement).getPropertyValue(
      "--compact-header-bottom",
    );
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const top = entry.rootBounds?.top ?? 0;
        setPassed(!entry.isIntersecting && entry.boundingClientRect.top < top);
      },
      { rootMargin: `-${Math.round(Number.parseFloat(header) || 0)}px 0px 0px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, shown]);
  return shown && passed;
}
