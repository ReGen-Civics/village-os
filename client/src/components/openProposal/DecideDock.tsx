/**
 * THE DECISION, WITHIN THUMB REACH (nightly rehearsal, 11 Nov 2026).
 *
 * On a phone the steward reads a whole proposal before the card that holds
 * Adopt and Decline: the rehearsal measured that row about seven screens below
 * where a person arrives. This keeps the SAME buttons pinned to the bottom of
 * the screen, above the member tab bar, in the save bar's look, until the
 * person scrolls down to the card. Then the row rests in its own place in the
 * card, where the note and anything still waiting sit just above it.
 *
 * One set of buttons, never a copy: the row is the card's own row, so tab
 * order, screen readers and every disabled rule stay exactly as the card has
 * them. A slot keeps the row's height while it floats, so nothing jumps.
 *
 * It never floats:
 * - on a desktop (768px and wider), where the card sits beside a wider read;
 * - while changes on the page wait to be saved, because the save bar owns the
 *   bottom of the screen then, and the terms should be saved before deciding;
 * - once the card has been scrolled past;
 * - where IntersectionObserver is missing (tests, old browsers): the row
 *   simply stays in the card;
 * - before the application reaches Agreement, when the page says so (`float`
 *   false; QA round 1: adopting is not the act before then);
 * - while a text field has focus, so a note being written is never covered.
 *
 * While it floats it carries `data-hides-fab`: the guide button sat over the
 * dock's corner, so it steps out until the row is back in its card.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { footReach } from "@/lib/footReach";
import { useUnsavedTotal } from "@/lib/unsavedChanges";

const PHONE = "(max-width: 767px)";

export default function DecideDock({ label, note, float = true, children }: {
  /** Words above the floating row, so it says what it is for. */
  label: string;
  /** A line under the label while floating, such as why Adopt waits. */
  note?: ReactNode;
  /** False keeps the row in its card: the page is not at the agreement yet. */
  float?: boolean;
  /** The row, or the row as it is while it floats: a thumb's width wants shorter words. */
  children: ReactNode | ((floating: boolean) => ReactNode);
}) {
  const slot = useRef<HTMLDivElement | null>(null);
  const row = useRef<HTMLDivElement | null>(null);
  const [below, setBelow] = useState(false);
  const [phone, setPhone] = useState(false);
  const [lift, setLift] = useState(0);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const unsaved = useUnsavedTotal();
  const [typing, setTyping] = useState(false);
  const docked = phone && below && unsaved === 0 && float && !typing;

  // A text field with focus keeps the row in its card: the phone's keyboard and the note come first.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const isText = (t: EventTarget | null) => t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && /^(text|search|email|url|tel|number)$/.test(t.type));
    const onIn = (e: FocusEvent) => setTyping(isText(e.target));
    const onOut = () => setTyping(false);
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(PHONE);
    const read = () => setPhone(mq.matches);
    read();
    mq.addEventListener?.("change", read);
    return () => mq.removeEventListener?.("change", read);
  }, []);

  useEffect(() => {
    if (!phone) return;
    const measure = () => setLift(footReach());
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [phone]);

  // The slot is "below" while its top is still under the visible part of the
  // screen (the tab bar's strip does not count as visible).
  useEffect(() => {
    const el = slot.current;
    if (!phone || !el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setBelow(!entry.isIntersecting && entry.boundingClientRect.top > 0);
        // The garden's foot grows with what it holds, so its height is read again as the row is about to float.
        setLift(footReach());
      },
      { rootMargin: `0px 0px -${Math.round(lift)}px 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [phone, lift]);

  // Keep the row's resting height on the slot, measured while it rests.
  useLayoutEffect(() => {
    if (docked || !row.current) return;
    setHeight(row.current.getBoundingClientRect().height);
  });

  return (
    <div ref={slot} data-decide-dock={docked ? "floating" : "resting"} style={docked ? { minHeight: height } : undefined}>
      <div
        ref={row}
        // While it floats the dock owns the bottom of the screen, corner included, so the
        // guide button steps out until the row rests in its card again (index.css, verify item 7).
        data-hides-fab={docked ? "" : undefined}
        role={docked ? "region" : undefined}
        aria-label={docked ? label : undefined}
        style={docked ? { bottom: lift } : undefined}
        className={docked ? "fixed inset-x-0 z-50 px-3" : undefined}
      >
        <div
          style={docked ? { maxWidth: "48rem", borderBottomWidth: 0 } : undefined}
          // It stands on the bar below it, flush: a gap there showed a slice of the page's text going by. With no bar it keeps
          // clear of the phone's own edge.
          className={docked ? `mx-auto rounded-t-2xl border border-border bg-card px-4 pt-3 text-card-foreground shadow-sm ${lift ? "pb-3" : "pb-[max(0.75rem,env(safe-area-inset-bottom))]"}` : undefined}
        >
          {docked && (
            <div className="mb-2 text-sm">
              <p className="font-medium text-foreground">{label}</p>
              {note && <div className="text-muted-foreground">{note}</div>}
            </div>
          )}
          {typeof children === "function" ? children(docked) : children}
        </div>
      </div>
    </div>
  );
}
