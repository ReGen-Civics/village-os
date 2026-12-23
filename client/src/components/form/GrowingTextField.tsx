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
 * - keeps a draft per place with `draftKey`, in this tab only, for a signed-in member (chat/chatDraft.ts), and tells the
 *   page through `onDraftKept` whether the browser really kept it;
 * - says it holds a prepared value with `prepared`, so the review mark can wrap it (data-prepared, below).
 *
 * The browser's speech service does the listening; MicButton says where the sound goes.
 */
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject, type TextareaHTMLAttributes } from "react";
import { useLingui } from "@lingui/react/macro";
import LazyMic from "./LazyMic";

const FullScreenWriter = lazy(() => import("./FullScreenWriter"));
import { caretPlaced, speakInto, typeInto } from "./spoken";
import { useFieldName } from "./fieldName";
import { NARROW_PX, PANEL_SHARE, PANEL_SHARE_NARROW, SHARE, composerCap, findPanel, fitTo, FOCUS_RING, frameRow, growHeight, keepSendInView, panelRoom, revealCaret, splitField, visibleRoom } from "./growRoom";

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
 * Past this many characters a text is taller than any box may grow, whatever its lines are: two thirds of a very tall
 * screen, in the widest column a page has, hold about 10,000. Its height is then the cap, known without laying the whole
 * text out again on every key, which a pasted call of 60,000 characters made slow on a phone (23 Dec 2026).
 */
const PAST_ANY_CAP = 20_000;

/**
 * Grow a textarea to its words, capped at a share of what is visible (or of its panel), and keep its foot in sight
 * while it has focus. Shared by GrowingTextField and VoiceArea, which grows the textarea it wraps.
 */
export function useGrowingBox(
  ref: RefObject<HTMLTextAreaElement | null>,
  frame: RefObject<HTMLElement | null>,
  { value, within, share = SHARE, saveRow }: { value?: unknown; within?: RefObject<HTMLElement | null>; share?: number; saveRow?: RefObject<HTMLElement | null> } = {},
): () => void {
  // The page's own height for the empty box (rows, h-*, min-h-*), read before the first fit.
  const floor = useRef(0);
  const fit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const hold = frame.current;
    if (!floor.current && !el.style.height && el.offsetHeight > 0) floor.current = el.offsetHeight;
    const cap = () => {
      const room = visibleRoom(hold ?? el);
      const visible = room.bottom - room.top;
      const panelEl = within?.current ?? findPanel(el);
      const panel = panelEl ? panelRoom(panelEl, visible) : undefined;
      return composerCap(visible, panel, share, isNarrow() ? PANEL_SHARE_NARROW : PANEL_SHARE);
    };
    if (el.value.length > PAST_ANY_CAP) {
      const height = `${cap()}px`;
      // Already there: nothing moves, and the browser keeps the caret in sight by itself.
      if (el.style.height !== height || el.style.overflowY !== "auto") {
        el.style.height = height;
        el.style.overflowY = "auto";
        revealCaret(el);
      }
    } else {
      // Hold the frame's height while the box is measured, so the page under it never jumps.
      if (hold) hold.style.minHeight = `${hold.offsetHeight}px`;
      el.style.overflowY = "hidden";
      el.style.height = "auto";
      if (el.scrollHeight > 0) {
        const natural = Math.max(growHeight(el.scrollHeight, el.offsetHeight, el.clientHeight), floor.current);
        const { height, scrolls } = fitTo(natural, cap());
        el.style.height = `${height}px`;
        el.style.overflowY = scrolls ? "auto" : "hidden";
        // The newest line stays in sight inside the box.
        if (scrolls) revealCaret(el);
      }
      if (hold) hold.style.minHeight = "";
    }
    // Being written in: the box's foot stays above the keyboard and the tab bar, and so does a Save drawn under it.
    if (hold && hold.contains(document.activeElement)) keepFoot(hold, saveRow?.current);
  }, [ref, frame, within, share, saveRow]);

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

function keepFoot(frame: HTMLElement, saveRow?: HTMLElement | null): void {
  keepSendInView(frame);
  if (saveRow) keepSendInView(saveRow, frame);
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
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <FullIcon />
      </button>
    ) : null;
  // The screen itself is fetched only when somebody opens it, so it rides no page's first view.
  const overlay =
    full && box.current ? (
      <Suspense fallback={null}>
        <FullScreenWriter source={box.current} name={fieldName} onClose={() => setFull(false)} />
      </Suspense>
    ) : null;
  return { full, long, corner, overlay };
}

export type GrowingTextFieldProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  ref?: Ref<HTMLTextAreaElement>;
  /** The voice button in the corner. On unless the page says otherwise. */
  mic?: boolean;
  /** The panel the box sits in, when it cannot be found by its role (a dialog or `data-text-panel` is found by itself). */
  within?: RefObject<HTMLElement | null>;
  /** The share of the visible screen it may take (two thirds). */
  share?: number;
  /** The row under the box that holds its Save, when the page draws it apart: kept above a phone's keyboard with the box. */
  saveRow?: RefObject<HTMLElement | null>;
  /** Classes for the frame around the box and its buttons; layout classes on `className` move there by themselves. */
  frameClassName?: string;
  /** Keep the words per place, in this tab, for a signed-in member: a closed panel or a reload opens on them. */
  draftKey?: string;
  /** With `draftKey`: told, as the words change, whether the browser really kept them (its storage can be full or closed). */
  onDraftKept?: (kept: boolean) => void;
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
  saveRow,
  frameClassName = "",
  draftKey,
  onDraftKept,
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
  useGrowingBox(own, frame, { value: rest.value, within, share, saveRow });

  // The frame wears the box's look; the textarea inside is bare; the buttons sit in a column beside it, never over it
  // (browser-smoke on train 151: a button lying over a field's own box is a field something covers).
  const { outer, look, field, sized } = splitField(className);
  const row = frameRow(outer, sized);
  const heard = (chunk: string) => {
    if (own.current) speakInto(own.current, chunk);
  };
  const shown = prepared && prepared.value.trim() && prepared.source.trim() ? prepared : null;
  const voiced = mic && !quiet;

  const box = (
    <textarea
      ref={setRef}
      rows={rows ?? 2}
      {...rest}
      style={style}
      onFocus={(e) => {
        caretPlaced(e.currentTarget);
        if (frame.current) keepFoot(frame.current, saveRow?.current);
        onFocus?.(e);
      }}
      onKeyDown={onKeyDown}
      data-text-field=""
      className={`block min-h-6 max-w-full min-w-0 flex-auto resize-none whitespace-pre-wrap break-words border-0 bg-transparent p-0 shadow-none outline-none ${field}`}
    />
  );

  return (
    <span
      ref={frame}
      data-text-frame=""
      className={`relative ${row.display} items-stretch ${row.outer} ${look} ${FOCUS_RING} ${frameClassName}`}
      data-prepared={shown ? (String(rest.value ?? "") === shown.value ? "as-prepared" : "edited") : undefined}
      data-prepared-source={shown ? shown.source : undefined}
      // A press on the frame's padding puts the caret in the box, as a press on the old box's edge did.
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget || !own.current) return;
        e.preventDefault();
        own.current.focus();
      }}
    >
      {box}
      {screen.corner || voiced ? (
        // The buttons are a finger's 44px; their margins tuck them into the frame's padding, beside the box.
        <span className={`-my-1.5 -mr-2 ml-1 flex shrink-0 flex-col items-center ${screen.corner ? "justify-between" : "justify-end"}`}>
          {screen.corner}
          {voiced ? (
            <span className="flex size-11 items-center justify-center">
              <LazyMic onText={heard} disabled={rest.disabled} fieldName={fieldName} />
            </span>
          ) : null}
        </span>
      ) : null}
      {footer}
      {screen.overlay}
      {draftKey ? <DraftKeeper box={own} draftKey={draftKey} value={rest.value} onKept={onDraftKept} /> : null}
    </span>
  );
}

/**
 * THE DRAFT PER PLACE, drawn only where a page asks for one (`draftKey`), so a box without one never reads who is
 * signed in. Read once into an empty box, written on every change, dropped when the box is emptied; kept under the
 * member's id in this tab only, never for a visitor (chat/chatDraft.ts), and cleared at sign-out.
 *
 * A BROWSER CAN REFUSE TO KEEP IT, its storage full or closed, and `writeDraft` says nothing. So the draft is read back,
 * and the page is told. The last copy that did fit is then taken away: it would come back after a reload as if it were
 * the whole, with the end missing.
 */
function DraftKeeper({ box, draftKey, value, onKept }: { box: RefObject<HTMLTextAreaElement | null>; draftKey: string; value: unknown; onKept?: (kept: boolean) => void }) {
  const userId = useOptionalAuth()?.user?.id;
  const key = draftKeyFor(userId, `field:${draftKey}`);
  useEffect(() => {
    const el = box.current;
    if (!key || !el || el.value) return;
    const kept = readDraft(key);
    if (kept) typeInto(el, kept);
  }, [key, box]);
  const told = useRef(onKept);
  told.current = onKept;
  useEffect(() => {
    if (!key || value === undefined) return;
    const words = String(value ?? "");
    writeDraft(key, words);
    const kept = readDraft(key) === words;
    if (!kept) writeDraft(key, "");
    told.current?.(kept);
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
