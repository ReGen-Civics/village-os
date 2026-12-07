/**
 * THE SMALL CHOICE (the integration lane's answer to "how do I move around with the switch on").
 *
 * Words in the app's own navigation (the top bar, the bottom tab bar, an open menu) are also a way to GO somewhere, so a
 * tap on them cannot be only "change these words". It shows this small chip beside the words with two plain choices:
 * change them, or go where the tap would have gone. On a button that opens a menu the second choice opens the menu
 * (`opens`). A control with no words (an icon) never gets here; it behaves as it always does. Esc, and a tap anywhere else, put the chip away.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/journey/look";
import { useEscape } from "./wordsKeys";

export default function WordsChoice({
  el,
  opens,
  onChange,
  onGo,
  onClose,
}: {
  el: Element;
  /** The words sit on a button that opens a menu: the second choice opens it. */
  opens?: boolean;
  onChange: () => void;
  onGo: () => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  useEscape(onClose);

  // Beside the words: below them, or above when they are near the foot of the screen (the bottom tab bar).
  useEffect(() => {
    const r = el.getBoundingClientRect();
    const w = Math.min(300, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
    const below = r.bottom + 150 < window.innerHeight;
    setPlace(
      below
        ? { left, top: r.bottom + 8, width: w }
        : { left, bottom: Math.max(8, window.innerHeight - r.top + 8), width: w }
    );
  }, [el]);

  // A tap anywhere else puts it away (the page's own taps are caught by the switch, which closes this first).
  useEffect(() => {
    const away = (e: Event) => {
      if (e.target instanceof Node && box.current?.contains(e.target)) return;
      onClose();
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [onClose]);

  useEffect(() => {
    if (place) box.current?.querySelector("button")?.focus();
  }, [place]);

  return (
    <div
      ref={box}
      role="dialog"
      aria-label={t({
        message: "What would you like to do?",
        context: "edit words: the small choice beside words in the menus, read aloud",
      })}
      data-words-ui=""
      data-words-choice=""
      data-scene=""
      style={place ?? { visibility: "hidden" }}
      className="sheet-night pointer-events-auto fixed z-[112] flex flex-col gap-2 rounded-2xl border border-border bg-background p-3 shadow-sm"
    >
      <button type="button" onClick={onChange} className={BTN_PRIMARY}>
        {t({
          message: "Change these words",
          context: "edit words: the choice beside words in the menus, change them",
        })}
      </button>
      <button type="button" onClick={onGo} className={BTN_SECONDARY}>
        {opens
          ? t({
              message: "Open the menu",
              context: "edit words: the choice beside words on a button that opens a menu, open it",
            })
          : t({
              message: "Go there",
              context: "edit words: does what the tap would have done",
            })}
      </button>
    </div>
  );
}
