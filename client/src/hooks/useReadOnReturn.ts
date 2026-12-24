import { useEffect, useRef, type RefObject } from "react";

/** A return fires `focus` and `visibilitychange` both, and people flick between tabs: one read answers for all of it. */
const GAP_MS = 3_000;

/** A field somebody may be filling, or a choice made and not sent (`data-unsaved`). One folded away is not in use. */
const formOpen = (root: Element | null): boolean =>
  Array.from(root?.querySelectorAll("input, textarea, select, [data-unsaved]") ?? []).some((f) => !f.closest("details:not([open])"));

/**
 * COME BACK TO THE PAGE AND IT ALREADY KNOWS. Booking a conversation opens another tab: a person books, comes back, and
 * the page they left still told them to book. This calls `read` when they return to it, at most once every few seconds,
 * and never while a form inside `root` is open, so nothing typed is lost.
 */
export function useReadOnReturn(root: RefObject<Element | null>, read: () => void): void {
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    let last = Date.now();
    const back = () => {
      if (document.visibilityState === "hidden" || Date.now() - last < GAP_MS || formOpen(root.current)) return;
      last = Date.now();
      latest.current();
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [root]);
}
