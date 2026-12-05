import { useSyncExternalStore } from "react";
import { authToken, gameFetch } from "@/lib/gameApi";
import { heldCapabilities } from "@/lib/myCapabilities";
import type { WordsDesk } from "@/components/words/wordsApi";
import type { CompiledCatalog } from "./i18n";
import { clearMyWords, setMyWords } from "./villageWords";

/**
 * THE HOLDER'S WORDS: ONE PATH, ONE ANSWER (docs/EDIT_WORDS_SPEC.md 8.1).
 *
 * A person who may edit words sees their own future, and everything that wants to know about the desk (the menu row, the
 * bar's count, the list, the Greenhouse view, the words laid over the page) reads the SAME cached answer from here. The
 * order is fixed:
 *
 *   1. Signed out: nothing is asked.
 *   2. Signed in: the viewer's own keys (GET /api/me/capabilities, read once per session and shared with every page that
 *      asks it, lib/myCapabilities.ts). A member who does not hold `story.tell` stops here: no request to the desk is ever
 *      made for them, so no refusal lands in their console.
 *   3. A holder: GET /api/words-desk once. The answer is kept; a save, an undo or a publish asks again through
 *      `refreshDesk`, and the new answer replaces the old for everything that reads it.
 *
 * It is a tiny module in the first chunk (the menu row needs the answer); the types it names are erased at build time and
 * the screens that use the desk's lists are in the lazy chunk.
 */

export type MayEdit = "unknown" | "no" | "yes";

export interface Holder {
  /** Whether the server says this person may edit words (a holder, with the feature switched on). */
  may: MayEdit;
  /** The desk as last read; null until it has been, and for anyone who may not. */
  desk: WordsDesk | null;
  /** True when the last read of the desk could not be answered (the screens say so in words of their own). */
  failed: boolean;
  loading: boolean;
}

const NOBODY: Holder = { may: "unknown", desk: null, failed: false, loading: false };
let held: Holder = NOBODY;
/** The sign-in this answer is for. */
let heldFor: string | null = null;
let asking: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (next: Holder) => {
  held = next;
  listeners.forEach((l) => l());
};

/** The answer as it stands (for code outside React). */
export const getHolder = (): Holder => held;

/** The answer, for a component. It re-renders when the answer changes. */
export function useHolder(): Holder {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => held,
    () => NOBODY,
  );
}

/** Whether this sign-in is the one the answer is for. */
export const holderIs = (token: string | null): boolean => !!token && heldFor === token;

/** Lay the holder's own waiting and live words over the page, language by language, and forget the ones the desk no longer lists. */
const laidFor = new Set<string>();
function lay(mine: Record<string, CompiledCatalog> | undefined): void {
  const next = mine && typeof mine === "object" ? mine : {};
  laidFor.forEach((locale) => {
    if (!next[locale]) setMyWords(locale, {});
  });
  laidFor.clear();
  Object.keys(next).forEach((locale) => {
    laidFor.add(locale);
    setMyWords(locale, next[locale]);
  });
}

/** Forget everything (signed out, or a person who no longer holds the power). */
export function forgetHolder(): void {
  heldFor = null;
  asking = null;
  laidFor.clear();
  clearMyWords();
  set(NOBODY);
}

/**
 * Read the desk (GET /api/words-desk) and lay the holder's words from the answer. Returns the desk, or null when the
 * server said no or could not be reached (then `failed` is true for a person who is already a holder).
 */
export async function refreshDesk(): Promise<WordsDesk | null> {
  const token = authToken();
  if (!token) return null;
  set({ ...held, loading: true });
  try {
    const r = await gameFetch("/api/words-desk");
    if (authToken() !== token) return null;
    if (!r.ok) {
      // A refusal is a plain "no"; a failure to answer leaves what was known.
      if (r.status === 401 || r.status === 403) {
        lay(undefined);
        set({ may: "no", desk: null, failed: false, loading: false });
      } else {
        set({ ...held, failed: true, loading: false });
      }
      return null;
    }
    const desk = (await r.json()) as WordsDesk;
    if (authToken() !== token) return null;
    const on = desk?.on === true;
    lay(on ? desk.mine : undefined);
    set({ may: on ? "yes" : "no", desk: on ? desk : null, failed: false, loading: false });
    return on ? desk : null;
  } catch {
    // The holder keeps what they had; the page reads as the platform's words and the village's.
    set({ ...held, failed: true, loading: false });
    return null;
  }
}

/**
 * Once after sign-in (LocaleRoot calls it): keys first, the desk only for a holder. Calling it again for the same sign-in
 * costs nothing: the answer is already held.
 */
export function loadMyWords(): Promise<void> {
  const token = authToken();
  if (!token) {
    forgetHolder();
    return Promise.resolve();
  }
  if (heldFor === token && asking) return asking;
  if (heldFor !== token) {
    clearMyWords();
    laidFor.clear();
    set(NOBODY);
  }
  heldFor = token;
  const mine = (async () => {
    const caps = await heldCapabilities();
    if (authToken() !== token) return;
    if (caps === null) {
      // Not known (a failed read): nothing is guessed. A later call asks again.
      set({ ...NOBODY });
      if (heldFor === token) asking = null;
      return;
    }
    if (!caps.has("story.tell")) {
      set({ may: "no", desk: null, failed: false, loading: false });
      return;
    }
    await refreshDesk();
  })();
  asking = mine;
  return mine;
}
