/**
 * HOW FAR A TEXT BOX GROWS (Rye, 28 Nov 2026, PASS-2: "expand with the text to a maximum of ~2/3 ... of the screen
 * size (or section size if it's in a side section)").
 *
 * The box grows line by line up to two thirds of the height of whatever holds it: a side panel, a dialog, or the
 * window when it stands alone. In the composer shape the conversation above keeps at least a third of the holder,
 * whatever else the holder carries (a greeting, a title). Past the ceiling the box scrolls inside itself.
 *
 * PURE, so the arithmetic is tested without a layout engine; `measureCeiling` reads the heights off the page.
 */
import { MIN_HEIGHT } from "@/components/chat/ChatComposer";

/** The share of its holder a box may take. */
export const GROW_SHARE = 2 / 3;
/** The share of the holder the conversation always keeps, in the composer shape. */
export const KEEP_SHARE = 1 / 3;

export interface CeilingInput {
  /** The holder's height in pixels. */
  holder: number;
  /** The height of the holder's other parts (a greeting, a title), never the conversation or the composer. */
  chrome?: number;
  /** The buttons' row when it sits under the box. */
  below?: number;
  /** The composer shape: the conversation keeps a third. */
  keepConversation?: boolean;
}

/** The tallest the box may be. Never under one line (44px). */
export function kitCeiling({ holder, chrome = 0, below = 0, keepConversation = false }: CeilingInput): number {
  let cap = holder * GROW_SHARE - below;
  if (keepConversation) cap = Math.min(cap, holder * (1 - KEEP_SHARE) - chrome - below);
  return Math.max(MIN_HEIGHT, Math.floor(cap));
}

/** An element's drawn height: clientHeight where the page lays it out, else its box. */
function heightOf(el: Element | null | undefined): number {
  if (!el) return 0;
  const h = (el as HTMLElement).clientHeight || (el as HTMLElement).offsetHeight || el.getBoundingClientRect().height;
  return Number.isFinite(h) ? h : 0;
}

/**
 * The ceiling read off the page: the holder's height, and in the composer shape the height of every child of the
 * holder that is neither the conversation nor the part holding the box. Undefined when there is no holder (the
 * window then decides, inside ChatComposer) or it has no height yet.
 */
export function measureCeiling(
  holder: HTMLElement | null | undefined,
  box: HTMLElement | null | undefined,
  conversation: HTMLElement | null | undefined,
  below: number,
): number | undefined {
  const h = heightOf(holder);
  if (!holder || h <= 0) return undefined;
  if (!conversation) return kitCeiling({ holder: h, below });
  let chrome = 0;
  for (const child of Array.from(holder.children)) {
    if (child === conversation || child.contains(conversation)) continue;
    if (box && child.contains(box)) continue;
    chrome += heightOf(child);
  }
  return kitCeiling({ holder: h, chrome, below, keepConversation: true });
}
