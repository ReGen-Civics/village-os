/**
 * WHAT WAS TYPED WHILE A SAVE WAS ON ITS WAY STAYS.
 *
 * The boxes stay open while the save bar saves (components/SaveBar.tsx), so by
 * the time the answer comes a draft may hold words that were never sent. A
 * panel that then set its draft to what was sent, or to what the server
 * stored, threw those words away and the bar said "Saved". Every panel hands
 * its draft to one of these instead, and the new words go on being counted.
 *
 * Each returns the updater for a state setter, so it reads the draft as it is
 * when the answer lands, and never the copy the save began with.
 */
import { useState } from "react";

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isDoc = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function settle(now: unknown, sent: unknown, stored: unknown): unknown {
  if (same(now, sent)) return stored;
  if (!isDoc(now) || !isDoc(sent) || !isDoc(stored)) return now;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(now)) {
    if (!(k in sent)) out[k] = now[k];
    else if (k in stored) out[k] = settle(now[k], sent[k], stored[k]);
    else if (!same(now[k], sent[k])) out[k] = now[k];
  }
  // What the server added. A key that was sent and is gone now was taken out by the person, and stays out.
  for (const k of Object.keys(stored)) if (!(k in now) && !(k in sent)) out[k] = stored[k];
  return out;
}

/**
 * After a save: what still reads as it was sent takes what the server stored,
 * and what was changed since stays. Field by field through a document; a list
 * is one value, because the server may hand it back in another order.
 */
export const keepTyped = <T>(sent: T, stored: T) => (now: T): T => settle(now, sent, stored) as T;

/** After a save of one draft per item: an item goes once it landed, unless it was changed or begun since. */
export const dropSent = <T>(sent: Record<string, T>, failed: (key: string) => boolean = () => false) => (now: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(now).filter(([k, v]) => !(k in sent) || failed(k) || !same(v, sent[k])));

/**
 * A draft seeded from a stored document, in the SAME render that first shows
 * it and again whenever a new document arrives (a load, a save).
 *
 * This was an effect once, and an effect runs after the paint: for one frame
 * the boxes showed their defaults, and an edit made in that frame was
 * overwritten when the effect landed. Setting state while rendering, keyed on
 * what was last seen, leaves no frame in between.
 *
 * `send` runs a save of the draft. The document that save brings back leaves
 * alone what was typed meanwhile; any other new document replaces the draft.
 * `onKept` is for what the stored document changes about a draft that stays.
 */
export function useSeededDraft<T>(source: unknown, seed: () => T, onKept: (draft: T) => T = (d) => d) {
  const [draft, setDraft] = useState<T>(seed);
  const [seen, setSeen] = useState<unknown>(source);
  const [sent, setSent] = useState<{ draft: T } | null>(null);
  if (seen !== source) {
    const stored = seed();
    setSeen(source);
    setSent(null);
    setDraft((now) => (!sent || same(now, sent.draft) ? stored : onKept(keepTyped(sent.draft, stored)(now))));
  }
  const send = async <R extends { ok: boolean }>(write: () => Promise<R>): Promise<R> => {
    setSent({ draft });
    let landed = false;
    try {
      const r = await write();
      landed = r.ok;
      return r;
    } finally {
      // A refused save brings no document back, so the next one to arrive is not its answer.
      if (!landed) setSent(null);
    }
  };
  return { draft, setDraft, send };
}
