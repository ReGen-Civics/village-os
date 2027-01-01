/**
 * WALKING THE STEPS BY KEY AND BY THUMB (client/src/pages/ProposeARole.tsx), out of the page so it stays readable.
 *
 * A desk's keys: Ctrl or Cmd with Enter moves on even from a long answer; the arrows walk the steps whenever the caret
 * is not in a field. A phone's swipe: the finger moving left walks on, right walks back, and a swipe that starts in a
 * field is the field's.
 */
import { useRef, type KeyboardEvent, type TouchEvent } from "react";
import { enterWalksOn, ownsKeys, swipeStep } from "./stones";

export function useStepGestures({ stone, last, next, back, send }: { stone: number; last: number; next: () => void; back: () => void; send: () => void }) {
  const touch = useRef<{ x: number; y: number; owned: boolean } | null>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (stone < last) next();
      else send();
      return;
    }
    // Enter in a one-line field walks on: before Send the form has no submit button, so the page says it itself.
    if (e.key === "Enter" && stone < last && enterWalksOn(e.target)) {
      e.preventDefault();
      next();
      return;
    }
    if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || ownsKeys(e.target)) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      next();
    } else if (e.key === "ArrowLeft" && stone > 0) {
      e.preventDefault();
      back();
    }
  };
  const onTouchStart = (e: TouchEvent) => {
    const p = e.touches[0];
    touch.current = p ? { x: p.clientX, y: p.clientY, owned: ownsKeys(e.target) } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    const p = e.changedTouches[0];
    if (!start || !p || start.owned) return;
    const step = swipeStep(p.clientX - start.x, p.clientY - start.y);
    if (step === 1) next();
    else if (step === -1 && stone > 0) back();
  };
  return { onKeyDown, onTouchStart, onTouchEnd };
}
