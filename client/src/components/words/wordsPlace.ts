/**
 * WHERE THE EDITOR STANDS ON A COMPUTER: beside the words it is changing, never over them, so a person watches the page
 * change as they type. It used to hang from the words' lower or upper edge, and over a long paragraph it covered the very
 * words being changed and ran off the top of the screen (seen live on the camp's page, 30 Dec 2026). Pure.
 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const GAP = 12;
const EDGE = 8;

/**
 * The first side with room for the whole editor, in the order right, left, below, above. With no such side it stands in
 * the corner that covers the least of the words. Always inside the screen and under Edit words' own bar (`topInset`).
 */
export function besideTheWords(
  words: Box,
  size: { width: number; height: number },
  screen: { width: number; height: number },
  topInset = 0
): { left: number; top: number } {
  const minTop = topInset + EDGE;
  const maxTop = Math.max(minTop, screen.height - size.height - EDGE);
  const maxLeft = Math.max(EDGE, screen.width - size.width - EDGE);
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  const level = clamp(words.top, minTop, maxTop);
  const along = clamp(words.left, EDGE, maxLeft);
  if (words.right + GAP <= maxLeft) return { left: words.right + GAP, top: level };
  if (words.left - GAP - size.width >= EDGE) return { left: words.left - GAP - size.width, top: level };
  if (words.bottom + GAP <= maxTop) return { left: along, top: Math.max(minTop, words.bottom + GAP) };
  if (words.top - GAP - size.height >= minTop) return { left: along, top: words.top - GAP - size.height };
  const covered = (p: { left: number; top: number }) =>
    Math.max(0, Math.min(p.left + size.width, words.right) - Math.max(p.left, words.left)) *
    Math.max(0, Math.min(p.top + size.height, words.bottom) - Math.max(p.top, words.top));
  return [
    { left: maxLeft, top: maxTop },
    { left: maxLeft, top: minTop },
    { left: EDGE, top: maxTop },
    { left: EDGE, top: minTop },
  ].reduce((best, p) => (covered(p) < covered(best) ? p : best));
}

/** Does the editor, standing here, lie over any of the words? */
export const liesOver = (at: { left: number; top: number }, size: { width: number; height: number }, words: Box): boolean =>
  at.left < words.right && at.left + size.width > words.left && at.top < words.bottom && at.top + size.height > words.top;

/** The words themselves, not the full width of the block that holds them. */
export function wordsBox(el: Element): Box {
  try {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return r;
  } catch {
    /* no layout to measure: the element's own box */
  }
  return el.getBoundingClientRect();
}
