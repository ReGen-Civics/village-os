/**
 * THE DESK'S ONE READ (docs/EDIT_WORDS_SPEC.md 5.2), shared by the bar's count, the Words waiting sheet and the Greenhouse
 * view, so a change made in one is seen by the others at once. Everything here is in the lazy chunk.
 */
import { useEffect, useSyncExternalStore } from "react";
import {
  getDesk,
  showMyWords,
  type WordsDesk,
  type WordsRow,
} from "./wordsApi";

interface Held {
  desk: WordsDesk | null;
  /** A plain sentence when the last read failed. */
  problem: string | null;
  loading: boolean;
}

let held: Held = { desk: null, problem: null, loading: false };
const listeners = new Set<() => void>();
const set = (next: Held) => {
  held = next;
  listeners.forEach(l => l());
};

/** Read the desk again. Lays the holder's own words over the page as it lands. */
export async function reloadDesk(): Promise<WordsDesk | null> {
  set({ ...held, loading: true });
  const r = await getDesk();
  if (r.ok) {
    showMyWords(r.data.mine ?? {});
    set({ desk: r.data, problem: null, loading: false });
    return r.data;
  }
  set({ ...held, problem: r.error, loading: false });
  return null;
}

/** The desk as last read, and a way to read it again. The first use reads it. */
export function useWordsDesk(): Held & {
  reload: () => Promise<WordsDesk | null>;
} {
  const now = useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => held,
    () => held
  );
  useEffect(() => {
    if (held.desk === null && !held.loading) void reloadDesk();
  }, []);
  return { ...now, reload: reloadDesk };
}

/** Changes that count as waiting in the bar: every waiting row a person has not still to say yes to. */
export const waitingCount = (desk: WordsDesk | null): number =>
  desk ? desk.waiting.filter(r => !r.drafted).length : 0;

/** For tests. */
export function forgetDesk(): void {
  set({ desk: null, problem: null, loading: false });
}

/** The live row, if any, for one message in one language. */
export const liveRowFor = (
  desk: WordsDesk | null,
  msgId: string,
  locale: string
): WordsRow | null =>
  desk?.live.find(r => r.msgId === msgId && r.locale === locale) ?? null;
export const waitingRowFor = (
  desk: WordsDesk | null,
  msgId: string,
  locale: string
): WordsRow | null =>
  desk?.waiting.find(r => r.msgId === msgId && r.locale === locale) ?? null;
