/** Where the save bar (components/SaveBar.tsx) stands, and the room the page keeps for it. */
import { useEffect, useState, type RefObject } from "react";
import { useKeyboardInset } from "./keyboardInset";

const BOTTOM_BARS = "[data-admin-bottom-bar], [data-kit-foot], [data-mobile-tabbar]";

/** The room the bar keeps at the end of the page while it shows: the old spacer's 7rem. */
export const SAVE_BAR_ROOM = "7rem";

/** The height of whichever bottom bar is showing, so the save bar sits above it. */
export function bottomBarHeight(): number {
  let h = 0;
  document.querySelectorAll<HTMLElement>(BOTTOM_BARS).forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && getComputedStyle(el).display !== "none") h = Math.max(h, r.height);
  });
  return h;
}

/** How far up from the foot of the screen the bar stands, in px. `bar` is all of it, and `foot` its row, without the list that opens over it. */
export function useSaveBarRoom(visible: boolean, bar: RefObject<HTMLElement | null>, foot: RefObject<HTMLElement | null>): number {
  const [lift, setLift] = useState(0);
  const keyboard = useKeyboardInset();
  // Sit above any bottom bar, and above a phone's keyboard; measured again when
  // the window or the bar changes size (Admin's bar only shows below the large
  // breakpoint, and a refusal makes this one taller).
  //
  // Room at the END of the page, so the bar never covers the last field. It
  // used to be a spacer drawn where the leading surface sat, which opened a
  // gap mid-page whenever that surface was near the top (Make this yours,
  // step 1). Padding the body puts the room where it is needed, wherever the
  // leader is mounted, and gives it back when the bar goes. Focus stops above
  // the bar too, and so do the notices (`--save-bar-top`, ui/sonner.tsx).
  useEffect(() => {
    if (!visible) return;
    const root = document.documentElement.style;
    const was = document.body.style.paddingBottom;
    const measure = () => {
      const up = Math.max(bottomBarHeight(), keyboard);
      const top = up + (foot.current?.offsetHeight ?? 0);
      setLift(up);
      document.body.style.paddingBottom = top - keyboard > 112 ? `${top - keyboard}px` : SAVE_BAR_ROOM;
      root.scrollPaddingBottom = `${top + 16}px`;
      root.setProperty("--save-bar-top", `${up + (bar.current?.offsetHeight ?? 0)}px`);
    };
    measure();
    // The first letter raises the bar, and it must not come up over the field that letter is in.
    const field = document.activeElement;
    if (field && field !== document.body && !bar.current?.contains(field)) field.scrollIntoView?.({ block: "nearest" });
    window.addEventListener("resize", measure);
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    if (bar.current) watch?.observe(bar.current);
    return () => {
      window.removeEventListener("resize", measure);
      watch?.disconnect();
      document.body.style.paddingBottom = was;
      root.scrollPaddingBottom = "";
      root.removeProperty("--save-bar-top");
    };
  }, [visible, keyboard, bar, foot]);
  return lift;
}
