import { useEffect, useRef } from "react";

/** While `when` holds, closing or reloading the page asks first (the browser's own question). A function is asked at that moment. */
export function useAskBeforeLeaving(when: boolean | (() => boolean)) {
  const now = useRef(when);
  now.current = when;
  const on = when !== false;
  useEffect(() => {
    if (!on) return;
    const ask = (e: BeforeUnloadEvent) => {
      if (typeof now.current === "function" && !now.current()) return;
      e.preventDefault();
      // Older engines ask only when this is set.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [on]);
}
