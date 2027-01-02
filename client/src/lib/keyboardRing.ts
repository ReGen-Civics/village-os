/**
 * THE RING OF A CHOICE WHOSE LABEL HIDES ITS INPUT.
 *
 * The label draws it (`by-keys:ring-2 by-keys:ring-ring`, the variant in index.css): a ring belongs under the label's own
 * edge, and an element laid over it leaves a hairline at the corners. In CSS alone a label can only ask for its input's
 * focus with `:has(:focus-visible)`, and one state inside `:has()` makes every element that comes or goes cost a restyle
 * of the whole page (noStateInHas.test.ts).
 *
 * So the page marks the label when the focus came by the keyboard, and the variant asks for the mark AND for the focus
 * itself. A choice that loses the focus, is switched off or leaves the page loses its ring at once, whatever its mark says.
 */
export function installKeyboardRing(page: Document = document): void {
  page.addEventListener("focusin", (e) => {
    // A window that gets the focus back may name the page itself, which is no element and sits in no label.
    const input = e.target;
    if (!(input instanceof Element)) return;
    input.closest("label")?.toggleAttribute("data-by-keys", input.matches(":focus-visible"));
  });
}
