/**
 * THE REVIEW PANEL'S OWN LINES IN THE READER'S LANGUAGE: the mirror of what it draws from `PANEL_WORDS` (shared/applicationReview.ts).
 * The shared table stays English for the server and the applicant's own pages. Typed off it, so a line changed there and not here
 * fails; panelWords.test.ts holds the English equal. A scorecard's levels and states are in scoreWords.ts, which others draw too.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it and skips one
// that only uses `msg` (client/src/components/roleCard/payBandWords.ts says the same).
import { i18n as appI18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { PANEL_WORDS } from "@shared/applicationReview";
import { useWords, type Drawn, type WordMirror } from "@/i18n/wordTable";

/** The rest of the shared table is the applicant's status page and the server's refusals. */
export type PanelLines = Pick<
  typeof PANEL_WORDS,
  | "heading" | "intro" | "yourTurn" | "levelLabel" | "evidenceLabel" | "submit" | "submitted" | "gutLabel" | "gutNoteLabel"
  | "recuse" | "recuseAsk" | "recuseYes" | "recuseNo" | "reasonLabel" | "final" | "minutes"
  | "adoptThisMoon" | "toTheVillage" | "toTheVillageLine"
>;

/** What keeps the runtime import a value; nothing reads it. */
export const compiledBy = appI18n;

export const PANEL_MIRROR: WordMirror<PanelLines> = {
  heading: msg({ message: "Conversations and scorecards", context: "review panel: heading" }),
  intro: msg({ message: "Each role the applicant talks with writes a scorecard alone, against the criteria, before reading anyone else's. Scorecards are never shown to the applicant and never reach a ballot.", context: "review panel: intro" }),
  yourTurn: (minutes) => msg({ message: `It is your turn: a ${minutes} minute conversation. Write your scorecard when you have talked.`, context: "review panel: yourTurn" }),
  levelLabel: msg({ message: "Level", context: "review panel: levelLabel" }),
  evidenceLabel: msg({ message: "One line of what you heard", context: "review panel: evidenceLabel" }),
  submit: msg({ message: "Add my scorecard", context: "review panel: submit" }),
  submitted: msg({ message: "Your scorecard is in.", context: "review panel: submitted" }),
  gutLabel: msg({ message: "Your gut: yes, no or not sure", context: "review panel: gutLabel" }),
  gutNoteLabel: msg({ message: "One line (optional)", context: "review panel: gutNoteLabel" }),
  recuse: msg({ message: "Step out of this proposal", context: "review panel: recuse" }),
  recuseAsk: msg({ message: "Stepping out is recorded. You will not be asked about this proposal again.", context: "review panel: recuseAsk" }),
  recuseYes: msg({ message: "Yes, step out", context: "review panel: recuseYes" }),
  recuseNo: msg({ message: "Stay", context: "review panel: recuseNo" }),
  reasonLabel: msg({ message: "Why (optional, one line)", context: "review panel: reasonLabel" }),
  final: msg({ message: "Final approval", context: "review panel: the mark on the last conversation" }),
  minutes: (n) => msg({ message: `${n} minutes`, context: "review panel: a conversation's length" }),
  adoptThisMoon: msg({ message: "Adopt for the moon running now", context: "review panel: adoptThisMoon" }),
  toTheVillage: msg({ message: "Take it to the village's vote", context: "review panel: toTheVillage" }),
  toTheVillageLine: msg({ message: "Nobody can adopt this at the door. It becomes a proposal the village can vote on.", context: "review panel: toTheVillageLine" }),
};

/** The panel's lines in the reader's language. */
export function usePanelWords(): Drawn<PanelLines> {
  return useWords(PANEL_MIRROR);
}
