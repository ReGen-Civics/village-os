/**
 * WHAT A PAGE SAYS ABOUT A NOTE OR A COMMENT (the lead, 23 Dec 2026): the day it was written, how long a call it holds, and
 * why it did not save. A conversation's notes and a card's comments say the same words (openProposal/WholeCall.tsx).
 */
import { useLingui } from "@lingui/react/macro";
import { talkLength, type RestOfText } from "@shared/wholeCall";

/**
 * A day said as a long date in the reader's language: "23 December 2026". A served day (YYYY-MM-DD, or the first ten
 * characters of a stored time) is the same day wherever it is read. A `moment` falls on the reader's own day.
 */
export function useDayWords(): (on: string, moment?: boolean) => string {
  const { i18n } = useLingui();
  return (on, moment) => {
    // Noon where the reader is, said where the reader is: a served day never slips to the one before or after.
    const at = new Date(moment ? on : `${on.slice(0, 10)}T12:00:00`);
    return Number.isNaN(at.getTime()) ? on : i18n.date(at, { day: "numeric", month: "long", year: "numeric" });
  };
}

/** About how much talk so many characters hold: "45 minutes", "1.5 hours". */
export function useTalk(): (chars: number) => string {
  const { t } = useLingui();
  return (chars) => {
    const { minutes, hours } = talkLength(chars);
    return hours
      ? t({ message: `${hours} hours`, context: "how long a written conversation is, inside a sentence: about 3 hours of talk" })
      : t({ message: `${minutes} minutes`, context: "how long a written conversation is, inside a sentence: about 45 minutes of talk" });
  };
}

/** How long a folded call was, to say after its writer and its day; nothing after a short note, which is all there. */
export function useHowLong(): (rest?: RestOfText) => string {
  const { t } = useLingui();
  const talk = useTalk();
  return (rest) => {
    if (!rest) return "";
    const length = talk(rest.chars);
    return ` · ${t({ message: `about ${length} of talk`, context: "how long a long note or comment is, after its writer and day" })}`;
  };
}

/** What became of a save, in the reader's words. */
export interface SaveAnswer {
  ok: boolean;
  words: string;
}

/** Why a save did not go through, by the server's answer (null when none came), and always where the words are now. */
export function useNotSaved(): (res: Response | null) => Promise<SaveAnswer> {
  const { t } = useLingui();
  const why = (status: unknown, code: unknown): string => {
    if (status === 401) return t({ message: "You are signed out, so this did not save. Copy your words first, then sign in again and paste them.", context: "a long note or comment: the save was refused because the sign-in ran out" });
    if (code === "decided") return t({ message: "This application has been decided, so it takes no new notes. Your words are still in the box, to copy.", context: "a long note or comment: the save was refused" });
    if (code === "not_open") return t({ message: "This conversation has not opened yet, so it takes no notes. Your words are still in the box.", context: "a long note or comment: the save was refused" });
    if (status === 429) return t({ message: "That is a lot in a short while, so this did not save. Your words are still in the box. Try again in a few minutes.", context: "a long note or comment: the save was refused" });
    return t({ message: "This did not save. Every word is still in the box. Try again.", context: "a long note or comment: the save failed" });
  };
  return async (res) => ({ ok: false, words: why(res?.status, (await res?.json().catch(() => null))?.error) });
}
