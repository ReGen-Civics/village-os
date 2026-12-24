import { useEffect } from "react";

/** While `when` holds, closing or reloading the page asks first (the browser's own question). */
export function useAskBeforeLeaving(when: boolean) {
  useEffect(() => {
    if (!when) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Older engines ask only when this is set.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [when]);
}
