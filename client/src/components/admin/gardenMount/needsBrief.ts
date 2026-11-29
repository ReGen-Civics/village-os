/**
 * WHAT THE GUIDE SAYS FIRST, FROM THE GARDEN'S ONE RESULT (the Fire's 5e, 28 Nov 2026): the guide's greeting and the
 * band's next door read the same answer as the lanterns and the "Needs you" strip, so they can never disagree.
 *
 * `first.door` is where that first thing is decided: a tab of Admin, or an address of its own. The band's "Open the
 * next" opens it.
 *
 * The garden's shell publishes it from gardenNeeds (needs.ts) while the grounds are drawn; the guide's host, which sits
 * outside the shell, reads it. Plain words only, already in the reader's language. It imports nothing of the garden:
 * the host is in Admin's own load, which fetches no garden code while the garden's dial is off.
 */
import { useSyncExternalStore } from "react";

export interface NeedsBrief {
  /** The first thing waiting on this person, in the list's one order: a sentence, and its short form. */
  first: { full: string; brief: string; door?: { tab: string } | { href: string } } | null;
  /** True only when every place could say, and nothing waits anywhere. */
  nothingWaits: boolean;
}

let current: NeedsBrief | null = null;
const listeners = new Set<() => void>();

/** Publish the brief (null when the garden is not drawn). Unchanged words notify nobody. */
export function publishNeedsBrief(next: NeedsBrief | null): void {
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  listeners.forEach((fn) => fn());
}

/** The brief as published now, for a reader outside React. */
export function needsBriefNow(): NeedsBrief | null {
  return current;
}

/** The brief, kept current. Null while the garden has published none. */
export function useNeedsBrief(): NeedsBrief | null {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
    () => null,
  );
}
