/**
 * A LONG TEXT BOX YOU CAN TALK TO (Rye, 2026-11-09: "whenever long text is
 * about to be used to offer a mic option to talk directly to the field or
 * talk it out with Sera").
 *
 * Wrap any `<textarea>`:
 *
 *   <VoiceArea value={about} onValue={setAbout} talk={{ label: "About you", purpose: "..." }}>
 *     <textarea value={about} onChange={...} className="..." />
 *   </VoiceArea>
 *
 * The box grows with its words to two thirds of the visible screen, or half its
 * dialog, then scrolls inside itself (the standard, docs/TEXT_BOXES.md;
 * useGrowingBox in components/form/GrowingTextField.tsx). Two things appear:
 *   - the mic (MicButton, fetched after the page draws): the browser's speech
 *     service turns speech into text (Google's in Chrome, Apple's in Safari; this
 *     village's server gets only the text), in the box's corner. Each finished
 *     phrase goes in at the caret. It draws nothing where the browser cannot listen.
 *   - "Talk it out" (with `talk`), under the box, for a signed-in member: a
 *     short conversation with their own guide, Maia or Sera, that ends in a
 *     draft they can use or ignore. It loads only when opened.
 */
import GuideDataLine from "@/components/guide/GuideDataLine";
import { Children, cloneElement, isValidElement, lazy, Suspense, useCallback, useRef, useState, type FocusEvent, type ReactElement, type ReactNode, type Ref } from "react";
import { MessageCircle } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import LazyMic from "@/components/form/LazyMic";
import { appendSpoken, caretPlaced, speakInto } from "@/components/form/spoken";
import { useGrowingBox, useWriteFullScreen } from "@/components/form/GrowingTextField";
import { useFieldName } from "@/components/form/fieldName";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { LimitSigns } from "@/components/form/LimitSigns";

const TalkItOut = lazy(() => import("./TalkItOut"));

export interface TalkTarget {
  /** The box's name as the page shows it ("About you"). */
  label: string;
  /** What the box is for, in a sentence, for the guide. */
  purpose?: string;
}

export default function VoiceArea({
  value,
  onValue,
  talk,
  disabled,
  limit,
  children,
}: {
  value: string;
  onValue: (next: string) => void;
  /** Offer "Talk it out" for this box. Members only; visitors get the mic alone. */
  talk?: TalkTarget;
  disabled?: boolean;
  /** A limit that never cuts: the count, the notices and the trim under the box (components/form/LimitSigns.tsx). */
  limit?: number;
  children: ReactNode;
}) {
  const { t } = useLingui();
  // Optional: a page rendered outside the auth provider still gets its mic.
  const user = useOptionalAuth()?.user ?? null;
  const [open, setOpen] = useState(false);
  const only = Children.only(children);
  // What is spoken or drafted goes in whole (the ops request of 19 Nov 2026: never cut silently); the box's own count shows a limit.
  const set = (next: string) => onValue(next);
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const theirRef = isValidElement(only) ? ((only as ReactElement<{ ref?: Ref<HTMLTextAreaElement> }>).props.ref ?? null) : null;
  const joinRef = useCallback(
    (node: HTMLTextAreaElement | null) => {
      boxRef.current = node;
      if (typeof theirRef === "function") theirRef(node);
      else if (theirRef && typeof theirRef === "object") (theirRef as { current: HTMLTextAreaElement | null }).current = node;
    },
    [theirRef],
  );
  // A raw <textarea> child is grown here; a GrowingField or GrowingTextField child grows itself.
  const raw = isValidElement(only) && only.type === "textarea";
  const none = useRef<HTMLTextAreaElement | null>(null);
  const fieldName = useFieldName(boxRef);
  const childRows = isValidElement(only) ? (only as ReactElement<{ rows?: number }>).props.rows : undefined;
  // On a phone a long box opens full screen (GrowingTextField's own, for a raw textarea here).
  const screen = useWriteFullScreen(boxRef, { enabled: raw, rows: childRows, value, fieldName, quiet: disabled });
  useGrowingBox(raw ? boxRef : none, frame, { value });
  // Room in the corner for the mic, so the last line of text never sits under it; the box sizes itself, so no handle.
  type Child = { className?: string; ref?: Ref<HTMLTextAreaElement>; onFocus?: (e: FocusEvent<HTMLTextAreaElement>) => void };
  const box = isValidElement(only)
    ? cloneElement(only as ReactElement<Child>, {
        ...(raw ? { ref: joinRef } : {}),
        className: `${(only as ReactElement<Child>).props.className ?? ""} pr-12 ${raw ? "resize-none" : ""}`,
        onFocus: (e: FocusEvent<HTMLTextAreaElement>) => {
          caretPlaced(e.currentTarget);
          (only as ReactElement<Child>).props.onFocus?.(e);
        },
      })
    : only;
  const heard = (chunk: string) => {
    const el = boxRef.current ?? frame.current?.querySelector("textarea") ?? null;
    if (el) speakInto(el, chunk);
    else set(appendSpoken(value, chunk));
  };

  return (
    <div className="space-y-2">
      <div ref={frame} className="relative">
        {box}
        {screen.corner}
        <span className="absolute bottom-2 right-2">
          <LazyMic disabled={disabled} onText={heard} fieldName={fieldName} />
        </span>
        {screen.overlay}
      </div>
      {limit ? <LimitSigns value={value} max={limit} /> : null}
      {talk && user && !open && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MessageCircle className="h-4 w-4 text-notice" aria-hidden="true" />
          {t({ message: "Talk it out", context: "voice field: opens a conversation with your guide about this box" })}
        </button>
        <GuideDataLine className="min-w-0 flex-1" />
        </div>
      )}
      {talk && user && open && (
        <Suspense fallback={null}>
          <TalkItOut
            target={talk}
            current={value}
            onUse={(draft) => set(draft)}
            onAdd={(draft) => set(value.trim() ? `${value.trimEnd()}\n\n${draft}` : draft)}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
