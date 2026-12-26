/**
 * THE CORNER STEPS OUT WHILE SOMEBODY WRITES ON A PHONE (verify B11): the keyboard pushes it up onto the very field.
 *
 * A mark on the page's root, `data-writing`, which index.css reads. It is a mark because the style that asked for the
 * focus itself, `:root:has(… :focus)`, made every page pay whenever anything came or went (noStateInHas.test.ts).
 *
 * A field that is taken out of the page, disabled or hidden while it has the focus (a sheet that closes, a form that was
 * sent) tells nobody that it lost it. So while the mark stands, it looks again several times a second at what really
 * has the focus.
 */
import { useEffect } from "react";

const WRITTEN_IN = 'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"]), textarea, select, [contenteditable="true"]';
const LOOK_AGAIN_MS = 250;

export function useStepsOutWhileWriting(): void {
  useEffect(() => {
    let timer = 0;
    const look = () => {
      const writing = !!document.activeElement?.matches(WRITTEN_IN);
      document.documentElement.toggleAttribute("data-writing", writing);
      window.clearTimeout(timer);
      if (writing) timer = window.setTimeout(look, LOOK_AGAIN_MS);
    };
    look();
    document.addEventListener("focusin", look);
    document.addEventListener("focusout", look);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusin", look);
      document.removeEventListener("focusout", look);
      document.documentElement.removeAttribute("data-writing");
    };
  }, []);
}
