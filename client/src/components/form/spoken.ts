/**
 * WHERE SPOKEN WORDS LAND (docs/TEXT_BOXES.md; the lead, 28 Nov 2026: dictation "adds at the cursor and never
 * replaces").
 *
 * Each finished phrase goes in at the caret, whole, with a space either side where the words around it need one. A
 * selection is never replaced: the words go in after it. A box nobody has put a caret in yet takes the words at its
 * end. Nothing is ever sent, saved or submitted by speaking: the words land in the box and the person edits and sends.
 *
 * `speakInto` writes through the box itself, the way typing does: the value is set and an `input` event fires, so the
 * page's own onChange runs whatever shape it has (`e.target.value`, a form library, an uncontrolled box).
 */
import { revealCaret } from "./growRoom";

/** Add a spoken phrase to the end of what is already written. */
export function appendSpoken(text: string, chunk: string): string {
  const said = chunk.trim();
  if (!said) return text;
  if (!text.trim()) return said;
  return /\s$/.test(text) ? `${text}${said}` : `${text} ${said}`;
}

/**
 * A spoken phrase added to the text, whole. A field's limit is shown and held at send, never applied by cutting
 * what was said (the ops request of 19 Nov 2026); `_maxLength` is read no more and kept for the callers' shape.
 */
export function spokenInto(value: string, chunk: string, _maxLength?: number): string {
  return appendSpoken(value, chunk);
}

/** A spoken phrase put in at the caret (`start` to `end`, a selection kept), and where the caret goes after it. */
export function insertSpoken(text: string, chunk: string, start: number, end: number): { text: string; caret: number } {
  const said = chunk.trim();
  const at = Math.min(Math.max(0, Math.max(start, end)), text.length);
  if (!said) return { text, caret: at };
  const before = text.slice(0, at);
  const after = text.slice(at);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const trail = after && !/^\s/.test(after) ? " " : "";
  const head = `${before}${lead}${said}`;
  return { text: `${head}${trail}${after}`, caret: head.length };
}

/** Boxes somebody has put a caret in. Until then spoken words go at the end, never at position 0. */
const placed = new WeakSet<HTMLElement>();

/** Mark a box as holding a caret the person placed (its focus handler calls this). */
export function caretPlaced(el: HTMLElement | null | undefined): void {
  if (el) placed.add(el);
}

type Box = HTMLTextAreaElement | HTMLInputElement;

/** Set a box's value the way typing does, so the page's onChange runs. */
export function typeInto(el: Box, next: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, next);
  else el.value = next;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Put one finished phrase into a box at its caret. Returns the box's new words. */
export function speakInto(el: Box, chunk: string): string {
  const known = placed.has(el) || document.activeElement === el;
  let start = el.value.length;
  let end = start;
  try {
    if (known) {
      start = el.selectionStart ?? start;
      end = el.selectionEnd ?? end;
    }
  } catch {
    // A box with no selection (never the case for the boxes that carry a mic): the end.
  }
  const { text, caret } = insertSpoken(el.value, chunk, start, end);
  if (text === el.value) return text;
  typeInto(el, text);
  try {
    el.setSelectionRange(caret, caret);
  } catch {
    // Kept at the end by the browser.
  }
  placed.add(el);
  if (el instanceof HTMLTextAreaElement) revealCaret(el);
  return text;
}
