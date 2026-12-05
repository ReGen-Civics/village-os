/**
 * THE SOFT OUTLINE round words that can be changed (docs/EDIT_WORDS_SPEC.md 2.2): an overlay that moves nothing on the
 * page, drawn over the element's box and kept in step with scrolling and resizing. Hidden from a screen reader (the bar
 * says what the keyboard's ring is on) and never takes a tap.
 */
import { useEffect, useState } from "react";

function useRect(el: Element | null): DOMRect | null {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!el) {
      setRect(null);
      return;
    }
    let frame = 0;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setRect(el.isConnected ? el.getBoundingClientRect() : null)
      );
    };
    setRect(el.getBoundingClientRect());
    window.addEventListener("scroll", read, true);
    window.addEventListener("resize", read);
    const watch =
      typeof ResizeObserver === "function" ? new ResizeObserver(read) : null;
    watch?.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", read, true);
      window.removeEventListener("resize", read);
      watch?.disconnect();
    };
  }, [el]);
  return rect;
}

export default function WordsOutline({
  el,
  kind = "point",
}: {
  el: Element | null;
  kind?: "point" | "ring";
}) {
  const rect = useRect(el);
  if (!el || !rect || rect.width === 0) return null;
  return (
    <div
      aria-hidden="true"
      data-words-ui=""
      data-words-outline={kind}
      className={`pointer-events-none fixed z-[69] rounded-md border-2 border-notice shadow-sm ${kind === "ring" ? "ring-2 ring-ring ring-offset-2" : ""}`}
      style={{
        left: rect.left - 4,
        top: rect.top - 3,
        width: rect.width + 8,
        height: rect.height + 6,
      }}
    />
  );
}
