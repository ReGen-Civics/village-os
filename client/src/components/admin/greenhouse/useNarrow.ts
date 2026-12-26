import { useEffect, useState } from "react";

/** A screen too narrow for a long hint inside a field (the Find box's cut at 390). */
export const NARROW_QUERY = "(max-width: 479px)";

function narrowNow(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(NARROW_QUERY).matches;
}

/** Whether the screen is narrow, kept current as it changes. False where the browser cannot say. */
export function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(narrowNow);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const q = window.matchMedia(NARROW_QUERY);
    const sync = () => setNarrow(q.matches);
    sync();
    q.addEventListener?.("change", sync);
    return () => q.removeEventListener?.("change", sync);
  }, []);
  return narrow;
}
