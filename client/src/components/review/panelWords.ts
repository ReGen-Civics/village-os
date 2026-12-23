/**
 * THE SCORECARD'S WORDS IN THE READER'S LANGUAGE: the mirror of the lines the review panel draws from `PANEL_WORDS`, and of
 * `LEVEL_WORDS` and `GUT_WORDS` (shared/applicationReview.ts). The shared tables stay English for the server and the
 * applicant's own pages. Typed off them, so a line changed there and not here fails; panelWords.test.ts holds the English equal.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it and skips one
// that only uses `msg` (client/src/components/roleCard/payBandWords.ts says the same).
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { GUT_WORDS, LEVEL_WORDS, PANEL_WORDS } from "@shared/applicationReview";
import { drawWords, useWords, type Drawn, type WordMirror } from "@/i18n/wordTable";

/** The panel's own lines. The rest of the shared table is the applicant's status page and the server's refusals. */
type PanelLines = Pick<
  typeof PANEL_WORDS,
  | "heading" | "intro" | "yourTurn" | "levelLabel" | "evidenceLabel" | "submit" | "submitted" | "gutLabel" | "gutNoteLabel" | "gutRead"
  | "recuse" | "recuseAsk" | "recuseYes" | "recuseNo" | "reasonLabel" | "waiting" | "open" | "scored" | "skipped" | "final" | "minutes"
  | "adoptThisMoon" | "toTheVillage" | "toTheVillageLine"
>;
export interface PanelTable {
  panel: PanelLines;
  level: typeof LEVEL_WORDS;
  gut: typeof GUT_WORDS;
}
export type PanelWords = Drawn<PanelTable>;

export const PANEL_MIRROR: WordMirror<PanelTable> = {
  panel: {
    heading: msg({ message: "Conversations and scorecards", context: "review panel: heading" }),
    intro: msg({ message: "Each role the applicant talks with writes a scorecard alone, against the criteria, before reading anyone else's. Scorecards are never shown to the applicant and never reach a ballot.", context: "review panel: intro" }),
    yourTurn: (minutes) => msg({ message: `It is your turn: a ${minutes} minute conversation. Write your scorecard when you have talked.`, context: "review panel: yourTurn" }),
    levelLabel: msg({ message: "Level", context: "review panel: levelLabel" }),
    evidenceLabel: msg({ message: "One line of what you heard", context: "review panel: evidenceLabel" }),
    submit: msg({ message: "Add my scorecard", context: "review panel: submit" }),
    submitted: msg({ message: "Your scorecard is in.", context: "review panel: submitted" }),
    gutLabel: msg({ message: "Your gut: yes, no or not sure", context: "review panel: gutLabel" }),
    gutNoteLabel: msg({ message: "One line (optional)", context: "review panel: gutNoteLabel" }),
    gutRead: msg({ message: "Gut", context: "review panel: gutRead" }),
    recuse: msg({ message: "Step out of this proposal", context: "review panel: recuse" }),
    recuseAsk: msg({ message: "Stepping out is recorded. You will not be asked about this proposal again.", context: "review panel: recuseAsk" }),
    recuseYes: msg({ message: "Yes, step out", context: "review panel: recuseYes" }),
    recuseNo: msg({ message: "Stay", context: "review panel: recuseNo" }),
    reasonLabel: msg({ message: "Why (optional, one line)", context: "review panel: reasonLabel" }),
    waiting: msg({ message: "Waiting", context: "review panel: a conversation's state" }),
    open: msg({ message: "Open now", context: "review panel: a conversation's state" }),
    scored: msg({ message: "Written up", context: "review panel: a conversation's state" }),
    skipped: msg({ message: "Skipped", context: "review panel: a conversation's state" }),
    final: msg({ message: "Final approval", context: "review panel: the mark on the last conversation" }),
    minutes: (n) => msg({ message: `${n} minutes`, context: "review panel: a conversation's length" }),
    adoptThisMoon: msg({ message: "Adopt for the moon running now", context: "review panel: adoptThisMoon" }),
    toTheVillage: msg({ message: "Take it to the village's vote", context: "review panel: toTheVillage" }),
    toTheVillageLine: msg({ message: "Nobody can adopt this at the door. It becomes a proposal the village can vote on.", context: "review panel: toTheVillageLine" }),
  },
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

/** The panel's words in `i18n`'s language, for code outside a component. */
export function panelWords(i18n: I18n = appI18n): PanelWords {
  return drawWords(PANEL_MIRROR, i18n);
}

/** The panel's words in the reader's language. */
export function usePanelWords(): PanelWords {
  return useWords(PANEL_MIRROR);
}
