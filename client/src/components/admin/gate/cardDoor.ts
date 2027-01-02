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
import { WAITING_ACT_ANCHOR, type MyAct, type WaitingAct } from "@shared/myNextStep";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";

type OpenView = (view: string, params?: Readonly<Record<string, string>>) => void;
/** A link's own two parts, spread on an `a`. */
export type Door = { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void };

/** A link's press that opens something here; with a key held, or another button, the browser does what it always does. */
export const inPlace = (open: () => void) => (e: MouseEvent<HTMLAnchorElement>): void => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault();
  open();
};

/** Puts the focus on a part of the page once the page has drawn it, unless the reader has put it somewhere themselves. */
function focusAt(id: string): void {
  let tries = 0;
  const look = () => {
    if (typeof document === "undefined") return;
    const at = document.getElementById(id);
    if (!at) return void (++tries < 30 && window.setTimeout(look, 200));
    if (document.activeElement && document.activeElement !== document.body) return;
    if (!at.hasAttribute("tabindex")) at.tabIndex = -1;
    at.focus({ preventScroll: true });
  };
  look();
}

/** A door to one of the Gate's views, at a part of it when one is named: opened in place, or as the browser would with a modifier. */
export function viewDoor(view: string, params: Readonly<Record<string, string>>, onOpenView?: OpenView, part: string | null = null): Door {
  const hash = part ? `#${part}` : "";
  return {
    href: `${viewAddress("gate", view, params)}${hash}`,
    onClick: onOpenView
      ? inPlace(() => {
          onOpenView(view, params);
          if (!part) return;
          // The application's page brings the part its address names into view, and again as the page grows
          // (openProposal/Walkthrough.tsx). The address is all it needs, and a refresh lands there too.
          window.history.replaceState(window.history.state, "", hash);
          focusAt(part);
        })
      : () => undefined,
  };
}

/**
 * Where on its page an act's door lands. Somebody to read opens at the top, on the person, with the decision beside them or at
 * the thumb; every other act opens where it is done (shared/myNextStep.ts).
 */
export const landsAt = (act: MyAct | WaitingAct): string | null => (act === "review" ? null : (WAITING_ACT_ANCHOR as Record<MyAct | WaitingAct, string>)[act]);

/**
 * A door to one application, at the act on its page when one is named. A member's opens its own page: the Gate does not draw it
 * yet (ApplicationPath.tsx), and a page whose one line says "Open it" is a press nobody needs (the walk of 23 Dec 2026).
 */
export const doorTo = (ref: string, part: string | null, onOpenView?: OpenView): Door =>
  ref.startsWith("sa-") ? { href: `/role-applications/${encodeURIComponent(ref)}`, onClick: () => undefined } : viewDoor("application", { id: ref }, onOpenView, part);

/** The one door on a card. */
export const DOOR_ATTR = "data-gate-door";

/** What on a card does its own thing: a click there never opens the card. */
export const OWN_ACTS = "a, button, input, textarea, select, summary, label, details[open], .gate-compact-more, [role='button'], [contenteditable='true']";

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
