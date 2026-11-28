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
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref, type RefObject, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { useLingui } from "@lingui/react/macro";
import LazyMic from "./LazyMic";
import { caretPlaced, speakInto, typeInto } from "./spoken";
import { useFieldName } from "./fieldName";
import { NARROW_PX, PANEL_SHARE, PANEL_SHARE_NARROW, SHARE, composerCap, findPanel, fitTo, frameDisplay, growHeight, keepSendInView, panelRoom, revealCaret, splitLayout, visibleRoom } from "./growRoom";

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
  { value, within, share = SHARE }: { value?: unknown; within?: RefObject<HTMLElement | null>; share?: number } = {},
): () => void {
  // The page's own height for the empty box (rows, h-*, min-h-*), read before the first fit.
  const floor = useRef(0);
  const fit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const hold = frame.current;
    if (!floor.current && !el.style.height && el.offsetHeight > 0) floor.current = el.offsetHeight;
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
  }, [ref, frame, within, share]);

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

/**
 * WRITE FULL SCREEN, on a phone, once a box is long (the lead's extras, 28 Nov 2026): three rows, or grown past about
 * three lines. A corner button opens a plain screen, drawn over the whole page (a portal, so no card's transform can
 * pin it inside the card), sized to the visual viewport so the keyboard never covers it: the box's name, Done, and a
 * box holding the same words with the voice button. Every keystroke and every spoken phrase is written through to the
 * page's own box the way typing is, so the page's onChange runs as usual. Escape or Done comes back to the page's box,
 * with the caret where it was left. Shared by GrowingTextField and VoiceArea.
 */
export function useWriteFullScreen(
  box: RefObject<HTMLTextAreaElement | null>,
  { enabled = true, rows, value, fieldName, quiet }: { enabled?: boolean; rows?: number; value?: unknown; fieldName: string; quiet?: boolean },
) {
  const { t } = useLingui();
  const [full, setFull] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    setLong(Boolean(enabled && el && isNarrow() && ((rows ?? 2) >= 3 || el.offsetHeight >= 100)));
  }, [box, value, rows, enabled]);
  const label = t({ message: "Write full screen", context: "text box: opens the box full screen on a phone" });
  const corner =
    long && !quiet && !full ? (
      <button
        type="button"
        onClick={() => setFull(true)}
        aria-label={fieldName ? `${label}: ${fieldName}` : label}
        title={label}
        className="absolute right-1 top-1 inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <FullIcon />
      </button>
    ) : null;
  const overlay = full && box.current ? <FullScreenWriter source={box.current} name={fieldName} onClose={() => setFull(false)} /> : null;
  return { full, long, corner, overlay };
}

const FULL_FIELD =
  "block h-full w-full min-w-0 resize-none whitespace-pre-wrap break-words rounded-xl border border-border bg-background px-3 py-2.5 pr-12 text-base text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function FullScreenWriter({ source, name, onClose }: { source: HTMLTextAreaElement; name: string; onClose: () => void }) {
  const { t } = useLingui();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [place, setPlace] = useState<CSSProperties>({ top: 0, height: "100dvh" });
  // Drawn at the page's root, the screen takes the colours of the box it came from, so a night card stays night.
  const [look] = useState(() => lookOf(source));
  const close = useCallback(() => {
    const el = ref.current;
    onClose();
    try {
      source.focus();
      if (el) source.setSelectionRange(el.selectionStart, el.selectionEnd);
    } catch {
      // The page's box keeps its own caret.
    }
  }, [onClose, source]);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.value = source.value;
      el.focus();
      const at = placedCaret(source);
      el.setSelectionRange(at[0], at[1]);
      revealCaret(el);
    }
    const vv = window.visualViewport;
    const fit = () => setPlace({ top: vv?.offsetTop ?? 0, height: vv?.height ?? window.innerHeight });
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    return () => {
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  }, [source]);
  const done = t({ message: "Done", context: "text box: leaves the full-screen writing view" });
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={name || t({ message: "Write full screen", context: "text box: opens the box full screen on a phone" })} className="fixed inset-x-0 z-[100] flex flex-col gap-2 bg-background p-3" style={{ ...place, backgroundColor: look.page, color: look.ink }} data-text-full-screen="">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-medium">{name}</span>
        <button
          type="button"
          onClick={close}
          aria-label={t({ message: "Done writing full screen", context: "text box: leaves the full-screen writing view" })}
          className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {done}
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <textarea
          ref={ref}
          aria-label={name || undefined}
          maxLength={source.maxLength > 0 ? source.maxLength : undefined}
          onInput={(e) => typeInto(source, e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            close();
          }}
          className={FULL_FIELD}
          style={{ backgroundColor: look.box, color: look.ink, borderColor: look.edge }}
        />
        <span className="absolute bottom-1 right-1">
          <LazyMic onText={(chunk) => ref.current && speakInto(ref.current, chunk)} fieldName={name} />
        </span>
      </div>
    </div>,
    document.body,
  );
}

/** The colours a box is drawn in, and the first solid colour behind it: what the full screen wears. */
function lookOf(el: HTMLElement): { page?: string; box?: string; ink?: string; edge?: string } {
  try {
    const own = getComputedStyle(el);
    const solid = (c: string) => c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c);
    let page: string | undefined;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const bg = getComputedStyle(p).backgroundColor;
      if (solid(bg)) {
        page = bg;
        break;
      }
    }
    return { page, box: solid(own.backgroundColor) ? own.backgroundColor : page, ink: own.color, edge: own.borderTopColor };
  } catch {
    return {};
  }
}

/** Where the page's box had its caret, or its end when nobody put one there. */
function placedCaret(el: HTMLTextAreaElement): [number, number] {
  try {
    return [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length];
  } catch {
    return [el.value.length, el.value.length];
  }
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
  const own = useRef<HTMLTextAreaElement | null>(null);
  const setRef = useJoinedRef(own, theirRef);
  const frame = useRef<HTMLSpanElement>(null);
  const fieldName = useFieldName(own);
  const quiet = rest.disabled || rest.readOnly;
  const screen = useWriteFullScreen(own, { enabled: fullScreen, rows, value: rest.value, fieldName, quiet });
  const long = screen.long;
  useGrowingBox(own, frame, { value: rest.value, within, share });

  const { outer, inner, sized } = splitLayout(className);
  const heard = (chunk: string) => {
    if (own.current) speakInto(own.current, chunk);
  };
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
      onKeyDown={onKeyDown}
      data-text-field=""
      className={`block min-h-11 max-w-full ${sized ? "w-full" : ""} min-w-0 resize-none whitespace-pre-wrap break-words ${mic || long ? "pr-12" : ""} ${inner}`}
    />
  );

  return (
    <span
      ref={frame}
      data-text-frame=""
      className={`relative ${frameDisplay(outer, sized)} ${outer} ${frameClassName}`}
      data-prepared={shown ? (String(rest.value ?? "") === shown.value ? "as-prepared" : "edited") : undefined}
      data-prepared-source={shown ? shown.source : undefined}
    >
      <span className="relative block">
        {box}
        {screen.corner}
        {mic && !quiet ? (
          <span className="absolute bottom-1 right-1">
            <LazyMic onText={heard} disabled={rest.disabled} fieldName={fieldName} />
          </span>
        ) : null}
      </span>
      {footer}
      {screen.overlay}
      {draftKey ? <DraftKeeper box={own} draftKey={draftKey} value={rest.value} /> : null}
    </span>
  );
}

/**
 * THE DRAFT PER PLACE, drawn only where a page asks for one (`draftKey`), so a box without one never reads who is
 * signed in. Read once into an empty box, written on every change, dropped when the box is emptied; kept under the
 * member's id in this tab only, never for a visitor (chat/chatDraft.ts), and cleared at sign-out.
 */
function DraftKeeper({ box, draftKey, value }: { box: RefObject<HTMLTextAreaElement | null>; draftKey: string; value: unknown }) {
  const userId = useOptionalAuth()?.user?.id;
  const key = draftKeyFor(userId, `field:${draftKey}`);
  useEffect(() => {
    const el = box.current;
    if (!key || !el || el.value) return;
    const kept = readDraft(key);
    if (kept) typeInto(el, kept);
  }, [key, box]);
  useEffect(() => {
    if (key && value !== undefined) writeDraft(key, String(value ?? ""));
  }, [key, value]);
  useEffect(() => {
    const el = box.current;
    if (!key || !el || value !== undefined) return;
    const keep = () => writeDraft(key, el.value);
    el.addEventListener("input", keep);
    return () => el.removeEventListener("input", keep);
  }, [key, value, box]);
  return null;
}
