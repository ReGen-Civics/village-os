/**
 * THE NAME OF THE FIELD A VOICE BUTTON BELONGS TO (a11y sweep P2-9, 14 Nov
 * 2026). Every "Speak instead of typing", "Record this answer" and clip player
 * on a form used to share one name, so a screen reader listing the buttons
 * heard the same words a dozen times. The field already has a name, its
 * <label>, so the buttons beside it read it from there: one source, nothing
 * for a call site to keep in step. The button's own words come first, so the
 * name still starts with what is on screen (WCAG 2.5.3, label in name).
 */
import { useEffect, useState, type RefObject } from "react";

const MAX = 80;

/** The field's label text (or its aria-label), once it is drawn. "" when it has neither. */
export function useFieldName(ref: RefObject<HTMLInputElement | HTMLTextAreaElement | null>): string {
  const [name, setName] = useState("");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // A label that wraps its box holds the words in the box too, and its buttons': read from a copy without them.
    const label = el.labels?.[0]?.cloneNode(true) as HTMLElement | undefined;
    label?.querySelectorAll("input,textarea,select,button").forEach((x) => x.remove());
    const text = (label?.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
    const next = text.length > MAX ? `${text.slice(0, MAX - 1).trimEnd()}…` : text;
    // Asked again after every draw, because a label can change; set only when it did. Setting the same name queued one
    // more draw behind every keystroke, and a key held down on a slow page never let that draw run: at fifty in a row
    // React stops the page with "Maximum update depth exceeded" (a crash report from production, December 2026).
    if (next !== name) setName(next);
  });
  return name;
}

/** A button's words with the field it acts on: "Record this answer: Why you, and why now". */
export const forField = (words: string, field: string): string => (field ? `${words}: ${field}` : words);
