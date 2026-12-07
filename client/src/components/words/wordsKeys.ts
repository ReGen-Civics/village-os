/**
 * ESCAPE FOR THE TOPMOST PIECE (docs/EDIT_WORDS_SPEC.md 8.3): the editor, the waiting sheet and the bar each close on Esc,
 * and only the one drawn last answers, so Esc over an editor opened from the sheet closes the editor and leaves the sheet.
 */
import { useEffect, useRef } from "react";

const stack: Array<() => void> = [];
let heard = false;

/**
 * Heard on `window` in the capture phase, before anything on the page: Esc over an editor opened on words inside a
 * dialog closes the editor and nothing else. A dialog library listens on `document` in the capture phase and the fix
 * desk on `window`, so heard any later the same Esc closed the dialog under the editor too.
 */
function onKey(e: KeyboardEvent) {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  const top = stack[stack.length - 1];
  if (!top) return;
  e.preventDefault();
  e.stopPropagation();
  top();
}

/** Call `onEscape` when Esc is pressed and this is the last piece to have asked. */
export function useEscape(onEscape: () => void, active = true): void {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    if (!active) return;
    const mine = () => latest.current();
    stack.push(mine);
    if (!heard) {
      window.addEventListener("keydown", onKey, true);
      heard = true;
    }
    return () => {
      const at = stack.lastIndexOf(mine);
      if (at >= 0) stack.splice(at, 1);
      if (stack.length === 0 && heard) {
        window.removeEventListener("keydown", onKey, true);
        heard = false;
      }
    };
  }, [active]);
}

/** Where focus was when something opened, so it can go back there when it closes. */
export function useFocusBack(): void {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => {
      if (before && document.contains(before))
        window.setTimeout(() => before.focus(), 0);
    };
  }, []);
}
