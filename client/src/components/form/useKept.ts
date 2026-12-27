/**
 * HALF-WRITTEN WORDS WAIT WITH THE PERSON THEY ARE ABOUT (23 Dec 2026). A page that moves from one person to the next starts
 * each of them clean, so what somebody was still writing has to be kept somewhere: under the place it was written for.
 *
 * It is `useState` for one place, on the store and the rules of every draft (components/chat/chatDraft.ts): this tab, this
 * member, never for a visitor, gone at sign-out. `draftKey` on a text box keeps one box that opens empty; this keeps whatever
 * the page holds, so a scorecard's choices and one-line fields come back too, and a box may open on words already saved.
 *
 * WRITTEN WHEN IT CHANGES, NEVER WHEN THE PAGE DRAWS. An effect that wrote the value under the key of the moment would, on
 * the draw after the place changed, put the last person's words under the next one's name.
 */
import { useCallback, useRef, useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { draftKeyFor, readDraft, writeDraft } from "@/components/chat/chatDraft";

type Kept<T> = { value: T } | null;

function keptUnder<T>(key: string | null): Kept<T> {
  const raw = key ? readDraft(key) : "";
  if (!raw) return null;
  try {
    return { value: JSON.parse(raw) as T };
  } catch {
    return null;
  }
}

/**
 * What the page holds at `place`, which is `saved` until somebody changes it. Only a difference from `saved` is kept, so
 * setting it back drops the draft. The third answer is for words that were just saved and stay on screen: it forgets the
 * draft and changes nothing the reader sees.
 */
export function useKept<T>(place: string, saved: T): [T, (next: T | ((was: T) => T)) => void, () => void] {
  const key = draftKeyFor(useOptionalAuth()?.user?.id, `kept:${place}`);
  const where = key ?? `:${place}`;
  const [held, setHeld] = useState<{ where: string; kept: Kept<T> }>(() => ({ where, kept: keptUnder<T>(key) }));
  const kept = held.where === where ? held.kept : keptUnder<T>(key);
  const value = kept ? kept.value : saved;
  const at = useRef({ key, where, value, saved });
  at.current = { key, where, value, saved };

  const set = useCallback((next: T | ((was: T) => T)) => {
    const a = at.current;
    const v = typeof next === "function" ? (next as (was: T) => T)(a.value) : next;
    // Two changes before the next draw build on each other.
    a.value = v;
    const words = JSON.stringify(v);
    const changed = words !== JSON.stringify(a.saved);
    // Here and not in an effect, so it also holds when the page has gone by the time an answer comes back.
    if (a.key) writeDraft(a.key, changed ? words : "");
    setHeld({ where: a.where, kept: changed ? { value: v } : null });
  }, []);

  const forget = useCallback(() => {
    if (at.current.key) writeDraft(at.current.key, "");
  }, []);

  return [value, set, forget];
}

/**
 * What waits at `place`, as it is stored, or "" when nothing does: for a page that keeps the words folded away, and for one
 * that must know whether the browser really kept them. Asked of the store each time it draws, because they may have been
 * saved from somewhere else.
 */
export function useStored(place: string): string {
  const key = draftKeyFor(useOptionalAuth()?.user?.id, `kept:${place}`);
  return key ? readDraft(key) : "";
}
