/**
 * THE BAR (docs/EDIT_WORDS_SPEC.md 2.1): a slim strip at the top of the page while Edit words is on. It says so, counts
 * the words waiting (a press opens the list), pauses taps, and turns the switch off. The page below it is moved down by
 * the bar's own height so nothing is covered.
 */
import { useLayoutEffect, useRef } from "react";
import { useLingui } from "@lingui/react/macro";

/** The bar's three buttons: the journey's own looks, narrower, so the bar stays one row on a phone (each is still 44px tall). */
const BAR_COUNT =
  "jw-btn inline-flex min-h-11 items-center justify-center rounded-lg border border-notice/70 px-2.5 text-sm font-medium text-notice hover:bg-notice/10";
const BAR_PAUSE =
  "jw-btn inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-2.5 text-sm font-medium text-foreground hover:bg-muted";
const BAR_DONE =
  "jw-btn inline-flex min-h-11 items-center justify-center rounded-lg bg-notice px-3.5 text-sm font-semibold text-background hover:bg-notice/90";

export default function WordsBar({
  count,
  paused,
  said,
  trouble = false,
  onUndo,
  onList,
  onPause,
  onDone,
}: {
  count: number;
  paused: boolean;
  /** A sentence read aloud once (a save went through, the ring moved). */
  said: string;
  /** What was said is a refusal: shown in place of the bar's own line. */
  trouble?: boolean;
  /** Takes back the last change to the village's own words, which went live as it was saved. */
  onUndo?: () => void;
  onList: () => void;
  onPause: () => void;
  onDone: () => void;
}) {
  const { t } = useLingui();
  const bar = useRef<HTMLDivElement>(null);

  // The page makes room for the bar, and gives the room back when the bar goes.
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const before = document.body.style.paddingTop;
    // A header that sticks to the top of the page sticks under the bar, not behind it.
    const style = document.createElement("style");
    style.setAttribute("data-words-bar-style", "");
    document.head.appendChild(style);
    const fit = () => {
      document.body.style.paddingTop = `${el.offsetHeight}px`;
      style.textContent = `header.sticky { top: ${el.offsetHeight}px; }`;
    };
    fit();
    const watch =
      typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    watch?.observe(el);
    return () => {
      watch?.disconnect();
      style.remove();
      document.body.style.paddingTop = before;
    };
  }, []);

  const waiting = t({
    message: `${count} waiting`,
    context: "edit words: the bar's count of changes waiting to go live",
  });
  return (
    <div
      ref={bar}
      role="region"
      aria-label={t({
        message: "Edit words",
        context: "edit words: the bar's name, read aloud",
      })}
      data-words-ui=""
      data-words-bar=""
      className="sheet-night pointer-events-auto fixed inset-x-0 top-0 z-[70] border-b border-border bg-card shadow-sm"
    >
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-1">
        <p className="min-w-0 flex-1 text-xs leading-tight text-foreground sm:text-sm">
          {paused ? (
            t({
              message: "Edit words is paused. Taps work as usual.",
              context: "edit words: the bar while paused",
            })
          ) : trouble ? (
            <span className="text-destructive">{said}</span>
          ) : onUndo ? (
            <>
              <span className="sm:hidden">
                {t({
                  message: "Saved.",
                  context: "edit words: the bar on a phone after the village's own words were saved, beside Undo",
                })}
              </span>
              <span className="hidden sm:inline">
                {t({
                  message: "Saved for everyone.",
                  context: "edit words: the bar after the village's own words were saved, beside Undo",
                })}
              </span>
            </>
          ) : (
            <>
              <span className="sm:hidden">
                {t({
                  message: "Tap any words to change them.",
                  context: "edit words: the bar's one line on a phone",
                })}
              </span>
              <span className="hidden sm:inline">
                {t({
                  message: "Edit words is on. Tap any words to change them.",
                  context: "edit words: the bar's one line",
                })}
              </span>
            </>
          )}
        </p>
        {onUndo && !paused ? (
          <button type="button" onClick={onUndo} data-words-undo="" className={BAR_PAUSE}>
            {t({ message: "Undo", context: "edit words: takes back the change to the village's own words that just went live" })}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onList}
          className={BAR_COUNT}
          aria-label={t({
            message: `Words waiting: ${count}. Open the list.`,
            context: "edit words: the count button's name, read aloud",
          })}
        >
          {waiting}
        </button>
        <button
          type="button"
          onClick={onPause}
          aria-pressed={paused}
          className={BAR_PAUSE}
        >
          {paused
            ? t({ message: "Resume", context: "edit words: ends the pause" })
            : t({
                message: "Pause",
                context: "edit words: taps work as usual until resumed",
              })}
        </button>
        <button type="button" onClick={onDone} className={BAR_DONE}>
          {t({
            message: "Done",
            context: "edit words: turns the switch off",
          })}
        </button>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {said}
      </p>
    </div>
  );
}
