/**
 * THE BAR (docs/EDIT_WORDS_SPEC.md 2.1): a slim strip at the top of the page while Edit words is on. It says so, counts
 * the words waiting (a press opens the list), pauses taps, and turns the switch off. The page below it is moved down by
 * the bar's own height so nothing is covered.
 */
import { useLayoutEffect, useRef } from "react";
import { useLingui } from "@lingui/react/macro";
import {
  BTN_NOTICE,
  BTN_PRIMARY,
  BTN_SECONDARY,
} from "@/components/journey/look";

export default function WordsBar({
  count,
  paused,
  said,
  onList,
  onPause,
  onDone,
}: {
  count: number;
  paused: boolean;
  /** A sentence read aloud once (a save went through, the ring moved). */
  said: string;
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
    const fit = () => {
      document.body.style.paddingTop = `${el.offsetHeight}px`;
    };
    fit();
    const watch =
      typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    watch?.observe(el);
    return () => {
      watch?.disconnect();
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
      className="sheet-night fixed inset-x-0 top-0 z-[70] border-b border-border bg-card shadow-sm"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
        <p className="min-w-0 basis-full text-sm text-foreground sm:flex-1 sm:basis-0">
          {paused
            ? t({
                message: "Edit words is paused. Taps work as usual.",
                context: "edit words: the bar while paused",
              })
            : t({
                message: "Edit words is on. Tap any words to change them.",
                context: "edit words: the bar's one line",
              })}
        </p>
        <div className="flex flex-1 items-center justify-end gap-2 sm:flex-none">
          <button
            type="button"
            onClick={onList}
            className={BTN_NOTICE}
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
            className={BTN_SECONDARY}
          >
            {paused
              ? t({ message: "Resume", context: "edit words: ends the pause" })
              : t({
                  message: "Pause",
                  context: "edit words: taps work as usual until resumed",
                })}
          </button>
          <button type="button" onClick={onDone} className={BTN_PRIMARY}>
            {t({
              message: "Done",
              context: "edit words: turns the switch off",
            })}
          </button>
        </div>
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {said}
      </p>
    </div>
  );
}
