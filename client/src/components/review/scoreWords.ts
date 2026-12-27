/**
 * A SCORECARD'S WORDS IN THE READER'S LANGUAGE: its levels, the gut answer and a conversation's state, drawn by the review panel and
 * by what is gathered for the final call. The mirror of `LEVEL_WORDS`, `GUT_WORDS` and five lines of `PANEL_WORDS`
 * (shared/applicationReview.ts); panelWords.test.ts holds the English equal.
 */
// A value import of the runtime: see panelWords.ts.
import { i18n as appI18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { GUT_WORDS, LEVEL_WORDS, PANEL_WORDS } from "@shared/applicationReview";
import { useWords, type Drawn, type WordMirror } from "@/i18n/wordTable";

export interface ScoreTable {
  state: Pick<typeof PANEL_WORDS, "waiting" | "open" | "scored" | "skipped">;
  gutRead: (typeof PANEL_WORDS)["gutRead"];
  level: typeof LEVEL_WORDS;
  gut: typeof GUT_WORDS;
}

/** What keeps the runtime import a value; nothing reads it. */
export const compiledBy = appI18n;

export const SCORE_MIRROR: WordMirror<ScoreTable> = {
  state: {
    waiting: msg({ message: "Waiting", context: "review panel: a conversation's state" }),
    open: msg({ message: "Open now", context: "review panel: a conversation's state" }),
    scored: msg({ message: "Written up", context: "review panel: a conversation's state" }),
    skipped: msg({ message: "Skipped", context: "review panel: a conversation's state" }),
  },
  gutRead: msg({ message: "Gut", context: "review panel: gutRead" }),
  level: {
    strong: msg({ message: "Strong", context: "review panel: a scorecard's level" }),
    solid: msg({ message: "Solid", context: "review panel: a scorecard's level" }),
    borderline: msg({ message: "Borderline", context: "review panel: a scorecard's level" }),
    not_yet: msg({ message: "Not yet", context: "review panel: a scorecard's level" }),
  },
  gut: {
    yes: msg({ message: "Yes", context: "review panel: the gut answer" }),
    no: msg({ message: "No", context: "review panel: the gut answer" }),
    unsure: msg({ message: "Not sure", context: "review panel: the gut answer" }),
  },
};

/** A scorecard's words in the reader's language. */
export function useScoreWords(): Drawn<ScoreTable> {
  return useWords(SCORE_MIRROR);
}
