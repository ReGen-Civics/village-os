/**
 * THE STANDARD LONG TEXT BOX (docs/TEXT_BOXES.md; the lead, 28 Nov 2026: every box should "expand with the text to a
 * maximum of ~2/3 ... of the screen size to grow and have easy scroll", and "all text boxes should also have the voice
 * to text option across the whole site").
 *
 * A drop-in `<textarea>`: the same props, the same onChange, the same ref. On top of that it
 *
 * - grows with its words from the rows its page gives it (one line by default) to two thirds of what is visible, or
 *   half its panel or dialog (growRoom.ts), then scrolls inside itself and keeps the newest line in sight;
 * - measures the VISUAL viewport, so on a phone the keyboard is taken off and the box never hides under it, and while
 *   it has focus its foot is kept above the keyboard and the tab bar;
 * - carries the voice button in its corner (LazyMic, fetched after the page draws). Each finished phrase goes in at
 *   the caret and never replaces a selection (spoken.ts); speaking never sends, saves or submits anything;
 * - on a phone, offers "Write full screen" once the box is long, a plain screen with the box and Done;
 * - keeps a draft per place with `draftKey`, in this tab only, for a signed-in member (chat/chatDraft.ts);
 * - says it holds a prepared value with `prepared`, so the review mark can wrap it (data-prepared, below).
 *
 * The browser's speech service does the listening; MicButton says where the sound goes.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref, type RefObject, type TextareaHTMLAttributes } from "react";
import { useLingui } from "@lingui/react/macro";
import LazyMic from "./LazyMic";
import { caretPlaced, speakInto, typeInto } from "./spoken";
import { useFieldName } from "./fieldName";
import { NARROW_PX, PANEL_SHARE, PANEL_SHARE_NARROW, SHARE, composerCap, findPanel, fitTo, growHeight, keepSendInView, panelRoom, revealCaret, splitLayout, visibleRoom } from "./growRoom";

export { splitLayout } from "./growRoom";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { draftKeyFor, readDraft, writeDraft } from "@/components/chat/chatDraft";

/** A value a guide or another role prepared for the person to review (the frame's PreparedForReview, #1924). */
export interface PreparedText {
  value: string;
  source: string;
}

const isNarrow = () => typeof window !== "undefined" && window.innerWidth < NARROW_PX;

/**
 * Grow a textarea to its words, capped at a share of what is visible (or of its panel), and keep its foot in sight
 * while it has focus. Shared by GrowingTextField and VoiceArea, which grows the textarea it wraps.
 */
export function useGrowingBox(
  ref: RefObject<HTMLTextAreaElement | null>,
  frame: RefObject<HTMLElement | null>,
  { value, within, share = SHARE, full = false }: { value?: unknown; within?: RefObject<HTMLElement | null>; share?: number; full?: boolean } = {},
): () => void {
  // The page's own height for the empty box (rows, h-*, min-h-*), read before the first fit.
  const floor = useRef(0);
  const fit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const hold = frame.current;
    if (!floor.current && !el.style.height && el.offsetHeight > 0) floor.current = el.offsetHeight;
    if (full && hold) {
      // Full screen: the box takes what the frame leaves it.
      const room = hold.clientHeight - (el.offsetTop - hold.offsetTop) - 12;
      el.style.height = `${Math.max(88, room)}px`;
      el.style.overflowY = "auto";
      revealCaret(el);
      return;
    }
    // Hold the frame's height while the box is measured, so the page under it never jumps.
    if (hold) hold.style.minHeight = `${hold.offsetHeight}px`;
    el.style.overflowY = "hidden";
    el.style.height = "auto";
    if (el.scrollHeight > 0) {
      const natural = Math.max(growHeight(el.scrollHeight, el.offsetHeight, el.clientHeight), floor.current);
      const room = visibleRoom(hold ?? el);
      const visible = room.bottom - room.top;
      const panelEl = within?.current ?? findPanel(el);
      const panel = panelEl ? panelRoom(panelEl, visible) : undefined;
      const { height, scrolls } = fitTo(natural, composerCap(visible, panel, share, isNarrow() ? PANEL_SHARE_NARROW : PANEL_SHARE));
      el.style.height = `${height}px`;
      el.style.overflowY = scrolls ? "auto" : "hidden";
      // The newest line stays in sight inside the box.
      if (scrolls) revealCaret(el);
    }
    if (hold) hold.style.minHeight = "";
    // Being written in: the box's foot stays above the keyboard and the tab bar.
    if (hold && hold.contains(document.activeElement)) keepSendInView(hold);
  }, [ref, frame, within, share, full]);

  useLayoutEffect(fit, [value, fit]);

  // The keyboard rising, a turned phone, a new width, or a hidden step shown: fit again.
  useEffect(() => {
    const vv = window.visualViewport;
    vv?.addEventListener("resize", fit);
    window.addEventListener("resize", fit);
    const el = ref.current;
    let width = el?.clientWidth ?? 0;
    const watch =
      el && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            if (el.clientWidth === width) return;
            width = el.clientWidth;
            fit();
          })
        : null;
    if (el) watch?.observe(el);
    // An uncontrolled box has no value prop to follow: its own typing refits it.
    el?.addEventListener("input", fit);
    return () => {
      vv?.removeEventListener("resize", fit);
      window.removeEventListener("resize", fit);
      el?.removeEventListener("input", fit);
      watch?.disconnect();
    };
  }, [fit, ref]);
  return fit;
}

/** Join refs: the box's own and the page's. */
function useJoinedRef<T>(own: RefObject<T | null>, theirs?: Ref<T>) {
  return useCallback(
    (node: T | null) => {
      own.current = node;
      if (typeof theirs === "function") theirs(node);
      else if (theirs && typeof theirs === "object") (theirs as { current: T | null }).current = node;
    },
    [own, theirs],
  );
}

/** Two arrows out to the corners: drawn here, so no icon joins the set every first view loads. */
function FullIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  );
}

export type GrowingTextFieldProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  ref?: Ref<HTMLTextAreaElement>;
  /** The voice button in the corner. On unless the page says otherwise. */
  mic?: boolean;
  /** The panel the box sits in, when it cannot be found by its role (a dialog or `data-text-panel` is found by itself). */
  within?: RefObject<HTMLElement | null>;
  /** The share of the visible screen it may take (two thirds). */
  share?: number;
  /** Classes for the frame around the box and its buttons; layout classes on `className` move there by themselves. */
  frameClassName?: string;
  /** Keep the words per place, in this tab, for a signed-in member: a closed panel or a reload opens on them. */
  draftKey?: string;
  /** This box holds a value somebody prepared for review: marked on the frame for PreparedForReview to wrap. */
  prepared?: PreparedText | null;
  /** Offer "Write full screen" on a phone once the box is long (default true). */
  fullScreen?: boolean;
  /** Under the box: a count, a hint. */
  footer?: ReactNode;
};

export default function GrowingTextField({
  ref: theirRef,
  mic = true,
  within,
  share,
  frameClassName = "",
  draftKey,
  prepared,
  fullScreen = true,
  footer,
  className = "",
  rows,
  style,
  onFocus,
  onKeyDown,
  ...rest
}: GrowingTextFieldProps) {
  const { t } = useLingui();
  const own = useRef<HTMLTextAreaElement | null>(null);
  const setRef = useJoinedRef(own, theirRef);
  const frame = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [long, setLong] = useState(false);
  const fieldName = useFieldName(own);
  const fit = useGrowingBox(own, frame, { value: rest.value, within, share, full });

  // A long box on a phone offers full screen: three lines' worth, or the page asked for three rows.
  useLayoutEffect(() => {
    const el = own.current;
    setLong(Boolean(fullScreen && el && isNarrow() && ((rows ?? 2) >= 3 || el.offsetHeight >= 100)));
  }, [rest.value, rows, fullScreen]);

  // Full screen follows the visual viewport, so the keyboard never covers the box.
  const [screenBox, setScreenBox] = useState<CSSProperties | null>(null);
  useEffect(() => {
    if (!full) {
      setScreenBox(null);
      return;
    }
    const vv = window.visualViewport;
    const place = () => setScreenBox({ top: vv?.offsetTop ?? 0, height: vv?.height ?? window.innerHeight });
    place();
    vv?.addEventListener("resize", place);
    vv?.addEventListener("scroll", place);
    own.current?.focus();
    return () => {
      vv?.removeEventListener("resize", place);
      vv?.removeEventListener("scroll", place);
    };
  }, [full]);
  useLayoutEffect(fit, [screenBox, fit]);

  // THE DRAFT PER PLACE. Read once into an empty box, written on every change, dropped when the box is emptied.
  const userId = useOptionalAuth()?.user?.id;
  const key = draftKey ? draftKeyFor(userId, `field:${draftKey}`) : null;
  useEffect(() => {
    const el = own.current;
    if (!key || !el || el.value) return;
    const kept = readDraft(key);
    if (kept) typeInto(el, kept);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (key && rest.value !== undefined) writeDraft(key, String(rest.value ?? ""));
  }, [key, rest.value]);
  useEffect(() => {
    const el = own.current;
    if (!key || !el || rest.value !== undefined) return;
    const keep = () => writeDraft(key, el.value);
    el.addEventListener("input", keep);
    return () => el.removeEventListener("input", keep);
  }, [key, rest.value]);

  const { outer, inner, sized } = splitLayout(className);
  const heard = (chunk: string) => {
    if (own.current) speakInto(own.current, chunk);
  };
  const quiet = rest.disabled || rest.readOnly;
  const shown = prepared && prepared.value.trim() && prepared.source.trim() ? prepared : null;

  const box = (
    <textarea
      ref={setRef}
      rows={rows ?? 2}
      {...rest}
      style={style}
      onFocus={(e) => {
        caretPlaced(e.currentTarget);
        if (frame.current) keepSendInView(frame.current);
        onFocus?.(e);
      }}
      onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Escape" && full) {
          e.preventDefault();
          setFull(false);
        }
        onKeyDown?.(e);
      }}
      data-text-field=""
      className={`block min-h-11 max-w-full ${sized || full ? "w-full" : ""} min-w-0 resize-none whitespace-pre-wrap break-words ${mic || long ? "pr-12" : ""} ${inner}`}
    />
  );

  const fullLabel = full
    ? t({ message: "Done writing full screen", context: "text box: leaves the full-screen writing view" })
    : t({ message: "Write full screen", context: "text box: opens the box full screen on a phone" });

  return (
    <div
      ref={frame}
      className={full ? "fixed inset-x-0 z-[70] flex flex-col gap-2 bg-background p-3" : `relative ${sized ? "" : "inline-block max-w-full align-top"} ${outer} ${frameClassName}`}
      style={full ? (screenBox ?? { top: 0, height: "100dvh" }) : undefined}
      role={full ? "dialog" : undefined}
      aria-modal={full ? true : undefined}
      aria-label={full ? fieldName || fullLabel : undefined}
      data-prepared={shown ? (String(rest.value ?? "") === shown.value ? "as-prepared" : "edited") : undefined}
      data-prepared-source={shown ? shown.source : undefined}
    >
      {full ? (
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-sm font-medium text-foreground">{fieldName}</span>
          <button
            type="button"
            onClick={() => setFull(false)}
            className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t({ message: "Done", context: "text box: leaves the full-screen writing view" })}
          </button>
        </div>
      ) : null}
      <div className={full ? "relative min-h-0 flex-1" : "relative"}>
        {box}
        {long && !quiet && !full ? (
          <button
            type="button"
            onClick={() => setFull(true)}
            aria-label={fieldName ? `${fullLabel}: ${fieldName}` : fullLabel}
            title={fullLabel}
            className="absolute right-1 top-1 inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <FullIcon />
          </button>
        ) : null}
        {mic && !quiet ? (
          <span className="absolute bottom-1 right-1">
            <LazyMic onText={heard} disabled={rest.disabled} fieldName={fieldName} />
          </span>
        ) : null}
      </div>
      {footer}
    </div>
  );
}
