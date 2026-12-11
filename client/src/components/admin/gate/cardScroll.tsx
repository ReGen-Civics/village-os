/**
 * BACK ON THE BOARD AT THE CARD YOU LEFT (the lead, 11 Dec 2026): "All proposals for the role" opens the board with
 * `card=<ref>`, and this brings that card into view once the board has drawn it. The board reads its cards after it
 * opens, so it looks for the card a few times, then gives up quietly: a card the board does not show is not an error.
 */
import { useEffect } from "react";

export function ScrollToCard({ cardRef, triesMs = 6000 }: { cardRef: string; triesMs?: number }) {
  useEffect(() => {
    const until = Date.now() + triesMs;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const look = () => {
      const el = document.querySelector<HTMLElement>(`[data-gate-card="${CSS.escape(cardRef)}"]`);
      if (el) {
        const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView?.({ block: "center", behavior: still ? "auto" : "smooth" });
        el.setAttribute("data-gate-card-returned", "");
        return;
      }
      if (Date.now() < until) timer = setTimeout(look, 150);
    };
    look();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [cardRef, triesMs]);
  return null;
}
