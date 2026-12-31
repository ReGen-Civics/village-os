/** Open whatever is folded around an element: a closed `<details>`, a disclosure, a tab. */
function unfold(el: Element) {
  for (let up = el.parentElement; up; up = up.parentElement) {
    if (up instanceof HTMLDetailsElement && !up.open && !el.closest("summary")) up.open = true;
    if (!up.id) continue;
    const door = document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(up.id)}"]`);
    if (door?.getAttribute("aria-expanded") === "false" || (door?.getAttribute("role") === "tab" && door.getAttribute("aria-selected") === "false")) door.click();
  }
}

const TAKES_FOCUS = "input, textarea, select, button, a[href], [contenteditable=true], [tabindex]";
/**
 * Take the person back to a field: open what it is folded in, scroll to it, put the focus in it and mark it for a
 * moment. The place may take a few frames to be drawn once its tab opens, so it is looked for until it is.
 */
export function goToField(find: () => Element | null | undefined, open?: () => void) {
  open?.();
  let looks = 0;
  const look = () => {
    const el = find();
    if (el) unfold(el);
    if (!el?.getClientRects().length && ++looks < 30) { requestAnimationFrame(look); return; }
    if (!el) return;
    const field = (el.matches(TAKES_FOCUS) ? el : el.querySelector(TAKES_FOCUS) ?? el) as HTMLElement;
    if (field === el && !el.matches(TAKES_FOCUS)) field.tabIndex = -1;
    field.focus({ preventScroll: true });
    // No behaviour named: the page's own style scrolls smoothly, and at once for reduced motion.
    el.scrollIntoView?.({ block: "center" });
    // A mark that holds still and then goes, so it is the same with reduced motion.
    const mark = { outline: "3px solid var(--color-notice)", outlineOffset: "4px" };
    (el.closest("[data-text-frame]") ?? el).animate?.([mark, mark], { duration: 2000 });
  };
  look();
}
