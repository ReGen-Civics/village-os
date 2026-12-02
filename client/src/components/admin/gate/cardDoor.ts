/**
 * A CARD OPENS FROM ITS BLANK SPACE (the lead, 2 Dec 2026: "the 'Open' button on the card needs to be much bigger and
 * more obvious and clicking on blank space on the card should open it as well").
 *
 * Every card on the Gate's board has one door: its Open, marked `data-gate-door`, the card's primary act, standing at
 * the head of the card beside the name. A click on the card's blank space presses that door, so the card opens exactly
 * as the door does (inside Admin, or a new tab with a modifier held). A click on anything that does its own thing (a
 * button, a link, a field, a folded box's summary, or anything inside a box that is open) does only that thing.
 *
 * Keyboard and screen readers are served by the door alone: it is the card's first stop and Enter opens it, so the
 * card itself takes no focus and nothing is announced twice. The card's click is a mouse convenience on top of it.
 */
import type { MouseEvent } from "react";

/** The one door on a card. */
export const DOOR_ATTR = "data-gate-door";

/** What on a card does its own thing: a click there never opens the card. */
export const OWN_ACTS = "a, button, input, textarea, select, summary, label, details[open], [role='button'], [contenteditable='true']";

/** Press the card's door when the click landed on its blank space. Wire it as the card's onClick. */
export function openFromBlank(e: MouseEvent<HTMLElement>): void {
  if (e.defaultPrevented || e.button !== 0) return;
  const card = e.currentTarget;
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return;
  const own = target.closest(OWN_ACTS);
  if (own && own !== card && card.contains(own)) return;
  // Someone selecting a name to copy it is not asking to open the card.
  if (typeof window.getSelection === "function" && (window.getSelection()?.toString() ?? "") !== "") return;
  const door = card.querySelector<HTMLAnchorElement>(`[${DOOR_ATTR}]`);
  if (!door) return;
  door.dispatchEvent(
    new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey }),
  );
}
