/**
 * WRITE FULL SCREEN, the screen itself (GrowingTextField.tsx, useWriteFullScreen, has the rule). Fetched only when
 * somebody opens it. Drawn at the page's root in the colours of the box it came from, sized to the visual viewport, and
 * every keystroke and spoken phrase is written through to the page's own box the way typing is.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useLingui } from "@lingui/react/macro";
import LazyMic from "./LazyMic";
import { speakInto, typeInto } from "./spoken";
import { revealCaret } from "./growRoom";

/** The frame wears the look and the focus ring; the box inside is bare; the mic sits beside the box, never over it. */
const FULL_FRAME = "relative flex min-h-0 flex-1 items-stretch rounded-xl border border-border bg-background px-3 py-2.5 text-base text-foreground focus-within:ring-2 focus-within:ring-ring";
const FULL_FIELD = "block h-full min-w-0 flex-auto resize-none whitespace-pre-wrap break-words border-0 bg-transparent p-0 outline-none";

export default function FullScreenWriter({ source, name, onClose }: { source: HTMLTextAreaElement; name: string; onClose: () => void }) {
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
      <div className={FULL_FRAME} style={{ backgroundColor: look.box, color: look.ink, borderColor: look.edge }}>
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
        />
        <span className="-mb-1.5 -mr-2 ml-1 flex size-11 shrink-0 items-center justify-center self-end">
          <LazyMic onText={(chunk) => ref.current && speakInto(ref.current, chunk)} fieldName={name} />
        </span>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The colours a box is drawn in, and the first solid colour behind it: what the full screen wears. The box itself is
 * bare inside its frame, so its fill and its edge are read from the nearest element that draws one.
 */
function lookOf(el: HTMLElement): { page?: string; box?: string; ink?: string; edge?: string } {
  try {
    const solid = (c: string) => !!c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c);
    let box: string | undefined;
    let page: string | undefined;
    let edge: string | undefined;
    for (let p: HTMLElement | null = el; p; p = p.parentElement) {
      const css = getComputedStyle(p);
      if (!edge && parseFloat(css.borderTopWidth) > 0) edge = css.borderTopColor;
      if (solid(css.backgroundColor)) {
        if (!box) box = css.backgroundColor;
        else {
          page = css.backgroundColor;
          break;
        }
      }
    }
    return { page: page ?? box, box, ink: getComputedStyle(el).color, edge };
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

