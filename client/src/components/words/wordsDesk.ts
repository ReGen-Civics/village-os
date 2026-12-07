/**
 * THE DESK'S ONE READ (docs/EDIT_WORDS_SPEC.md 5.2), shared by the menu row, the bar's count, the Words waiting sheet and
 * the Greenhouse view, so a change made in one is seen by the others at once. The answer is held by
 * client/src/i18n/holderWords.ts (one request after sign-in, one more after each save); this file only reads it.
 */
import { useEffect } from "react";
import { refreshDesk, useHolder } from "@/i18n/holderWords";
import type { WordsDesk, WordsRow } from "./wordsApi";

/** Read the desk again. Lays the holder's own words over the page as it lands. */
export const reloadDesk = (): Promise<WordsDesk | null> => refreshDesk();

/** The desk as last read, and a way to read it again. Asks only when nothing has been read yet. */
export function useWordsDesk(): {
  desk: WordsDesk | null;
  failed: boolean;
  loading: boolean;
  reload: () => Promise<WordsDesk | null>;
} {
  const now = useHolder();
  useEffect(() => {
    if (now.desk === null && !now.loading && now.may === "yes") void refreshDesk();
  }, [now.desk, now.loading, now.may]);
  return {
    desk: now.desk,
    failed: now.failed,
    loading: now.loading,
    reload: reloadDesk,
  };
}

/** Changes that count as waiting in the bar: every waiting row a person has not still to say yes to. */
export const waitingCount = (desk: WordsDesk | null): number =>
  desk ? desk.waiting.filter((r) => !r.drafted).length : 0;

/** The live row, if any, for one message in one language. */
export const liveRowFor = (
  desk: WordsDesk | null,
  msgId: string,
  locale: string,
): WordsRow | null =>
  desk?.live.find((r) => r.msgId === msgId && r.locale === locale) ?? null;
export const waitingRowFor = (
  desk: WordsDesk | null,
  msgId: string,
  locale: string,
): WordsRow | null =>
  desk?.waiting.find((r) => r.msgId === msgId && r.locale === locale) ?? null;
