import { describe, it } from "vitest";
import { GUT_WORDS, LEVEL_WORDS, PANEL_WORDS } from "@shared/applicationReview";
import { expectMirrorMatches } from "@/i18n/wordTableTesting";
import { PANEL_MIRROR, type PanelLines } from "./panelWords";
import { SCORE_MIRROR, type ScoreTable } from "./scoreWords";

/** The lines of the shared table a mirror holds: the rest is the applicant's status page and the server's. */
const linesOf = (mirror: object) => Object.fromEntries(Object.keys(mirror).map((k) => [k, PANEL_WORDS[k as keyof typeof PANEL_WORDS]]));

describe("the scorecard's words in the reader's language (23 Dec 2026)", () => {
  it("draws exactly the shared English, and every entry goes through the catalog", () => {
    expectMirrorMatches(linesOf(PANEL_MIRROR) as unknown as PanelLines, PANEL_MIRROR, { yourTurn: [[30], [60]], minutes: [[30]] });
    expectMirrorMatches({ state: linesOf(SCORE_MIRROR.state), gutRead: PANEL_WORDS.gutRead, level: LEVEL_WORDS, gut: GUT_WORDS } as unknown as ScoreTable, SCORE_MIRROR);
  });
});
